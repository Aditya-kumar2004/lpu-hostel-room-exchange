from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from exchanges.emails import send_proposal_decision_email, send_proposal_escalated_email
from exchanges.models import (
    ApprovalRecord,
    ExchangeRequest,
    MatchProposal,
    ProposalParticipant,
)
from exchanges.services.audit import record_audit_log
from exchanges.services.matcher import expire_stale_exchanges
from exchanges.services.transfers import TransferExecutionService
from hostels.models import RoomAllocation
from hostels.permissions import warden_can_manage_hostel
from notifications.models import Notification

User = get_user_model()


class ApprovalService:
    """Two-tier Warden and Chief Warden approval, rejection, and escalation service."""

    @staticmethod
    def _assert_approval_authority(approver, proposal, participants, decision):
        role = getattr(approver, "role", None)
        if role not in ("WARDEN", "CHIEF_WARDEN"):
            raise PermissionDenied(
                "Only Wardens and Chief Wardens are authorized to decide exchange proposals."
            )

        hostels = {p.from_room.block.hostel for p in participants} | {
            p.to_room.block.hostel for p in participants
        }
        hostel_codes = {h.code.upper() for h in hostels}

        if proposal.status == MatchProposal.ProposalStatus.PENDING_WARDEN_APPROVAL:
            if proposal.is_cross_hostel or len(hostel_codes) > 1:
                raise PermissionDenied(
                    "Cross-hostel proposals require Chief Warden review."
                )
            target_code = next(iter(hostel_codes), "")
            if role != "WARDEN" or not warden_can_manage_hostel(approver, target_code):
                raise PermissionDenied(
                    "Only the Warden assigned to this hostel can review this proposal."
                )
            return next(iter(hostels), None)

        if proposal.status == MatchProposal.ProposalStatus.PENDING_CHIEF_WARDEN_APPROVAL:
            if decision == ApprovalRecord.Decision.ESCALATED:
                raise ValidationError({"detail": ["This proposal is already queued for Chief Warden review."]})
            if role != "CHIEF_WARDEN":
                raise PermissionDenied(
                    "Only the Chief Warden can approve or reject cross-hostel or escalated proposals."
                )
            return next(iter(hostels), None) if len(hostels) == 1 else None

        raise ValidationError(
            {
                "detail": [
                    f"Proposal {proposal.proposal_code} is in status {proposal.status} and cannot be decided."
                ]
            }
        )

    @staticmethod
    def _verify_all_accepted_and_current(proposal, participants):
        if proposal.all_accepted_at is None or not all(
            p.response_status == ProposalParticipant.ResponseStatus.ACCEPTED for p in participants
        ):
            raise ValidationError(
                {"detail": ["All participants must accept the proposal before official approval."]}
            )
        for p in participants:
            alloc = RoomAllocation.objects.filter(
                student=p.student,
                status=RoomAllocation.AllocationStatus.ACTIVE,
            ).first()
            if alloc is None or alloc.room_id != p.from_room_id:
                raise ValidationError(
                    {
                        "detail": [
                            f"Participant {p.student.email} no longer holds active allocation in Room {p.from_room.room_number}."
                        ]
                    }
                )

    @classmethod
    def decide(cls, *, proposal_id, approver, decision, remarks):
        expire_stale_exchanges()
        cleaned_remarks = (remarks or "").strip()
        if not cleaned_remarks:
            raise ValidationError({"remarks": ["Decision remarks are required."]})

        now = timezone.now()
        with transaction.atomic():
            proposal = MatchProposal.objects.select_for_update().filter(pk=proposal_id).first()
            if proposal is None:
                raise NotFound("Match proposal not found.")

            if proposal.status == MatchProposal.ProposalStatus.EXPIRED:
                raise ValidationError(
                    {"detail": ["Expired proposals cannot be approved, rejected, or escalated."]}
                )

            participants = list(
                ProposalParticipant.objects.select_for_update()
                .select_related(
                    "student",
                    "exchange_request",
                    "from_room__block__hostel",
                    "to_room__block__hostel",
                )
                .filter(proposal=proposal)
                .order_by("id")
            )

            hostel_obj = cls._assert_approval_authority(approver, proposal, participants, decision)
            cls._verify_all_accepted_and_current(proposal, participants)

            req_ids = sorted(p.exchange_request_id for p in participants)
            ExchangeRequest.objects.select_for_update().filter(pk__in=req_ids).order_by("id")

            approval_record = ApprovalRecord.objects.create(
                proposal=proposal,
                approver=approver,
                approver_role=approver.role,
                hostel=hostel_obj,
                decision=decision,
                remarks=cleaned_remarks,
            )

            if decision == ApprovalRecord.Decision.ESCALATED:
                proposal.status = MatchProposal.ProposalStatus.PENDING_CHIEF_WARDEN_APPROVAL
                proposal.updated_at = now
                proposal.save(update_fields=["status", "updated_at"])

                chief_wardens = list(
                    User.objects.filter(role="CHIEF_WARDEN", is_active=True).order_by("id")
                )
                notifs = [
                    Notification(
                        recipient=cw,
                        category=Notification.Category.EXCHANGE_APPROVAL,
                        title=f"Escalated Proposal — {proposal.proposal_code}",
                        message=(
                            f"Warden escalated {proposal.get_proposal_type_display()} "
                            f"{proposal.proposal_code} to Chief Warden review. Remarks: {cleaned_remarks}"
                        ),
                    )
                    for cw in chief_wardens
                ]
                notifs.extend(
                    Notification(
                        recipient=p.student,
                        category=Notification.Category.EXCHANGE_APPROVAL,
                        title=f"Proposal Escalated ({proposal.proposal_code})",
                        message=(
                            f"Your proposal {proposal.proposal_code} was escalated by your Warden "
                            f"for Chief Warden review. Remarks: {cleaned_remarks}"
                        ),
                    )
                    for p in participants
                )
                Notification.objects.bulk_create(notifs)

                record_audit_log(
                    actor=approver,
                    action="PROPOSAL_ESCALATED",
                    entity_type="MatchProposal",
                    entity_id=proposal.proposal_code,
                    summary=f"{approver.role} escalated {proposal.proposal_code} to Chief Warden.",
                    details={"approval_id": approval_record.id, "remarks": cleaned_remarks},
                )
                student_recipients = [p.student for p in participants]
                transaction.on_commit(
                    lambda: (
                        [
                            send_proposal_escalated_email(cw, proposal, cleaned_remarks, is_staff=True)
                            for cw in chief_wardens
                        ],
                        [
                            send_proposal_escalated_email(u, proposal, cleaned_remarks, is_staff=False)
                            for u in student_recipients
                        ],
                    )
                )
                return proposal

            if decision == ApprovalRecord.Decision.REJECTED:
                proposal.status = MatchProposal.ProposalStatus.REJECTED
                proposal.updated_at = now
                proposal.save(update_fields=["status", "updated_at"])

                ExchangeRequest.objects.filter(pk__in=req_ids).update(
                    status=ExchangeRequest.RequestStatus.REJECTED,
                    updated_at=now,
                )
                Notification.objects.bulk_create(
                    [
                        Notification(
                            recipient=p.student,
                            category=Notification.Category.EXCHANGE_APPROVAL,
                            title=f"Proposal Rejected ({proposal.proposal_code})",
                            message=(
                                f"Your swap proposal {proposal.proposal_code} was rejected by "
                                f"{approver.role}. Remarks: {cleaned_remarks}"
                            ),
                        )
                        for p in participants
                    ]
                )
                record_audit_log(
                    actor=approver,
                    action="PROPOSAL_REJECTED",
                    entity_type="MatchProposal",
                    entity_id=proposal.proposal_code,
                    summary=f"{approver.role} rejected proposal {proposal.proposal_code}.",
                    details={"approval_id": approval_record.id, "remarks": cleaned_remarks},
                )
                student_recipients = [p.student for p in participants]
                transaction.on_commit(
                    lambda: [
                        send_proposal_decision_email(
                            u, proposal, approved=False, approver=approver, remarks=cleaned_remarks
                        )
                        for u in student_recipients
                    ]
                )
                return proposal

            # APPROVED -> Atomic room swap + permanent TransferRecord execution
            proposal.status = MatchProposal.ProposalStatus.APPROVED
            proposal.approved_at = now
            proposal.updated_at = now
            proposal.save(update_fields=["status", "approved_at", "updated_at"])

            ExchangeRequest.objects.filter(pk__in=req_ids).update(
                status=ExchangeRequest.RequestStatus.APPROVED,
                updated_at=now,
            )
            TransferExecutionService.execute(
                proposal=proposal,
                participants=participants,
                approver=approver,
                remarks=cleaned_remarks,
                now=now,
            )
            record_audit_log(
                actor=approver,
                action="PROPOSAL_APPROVED",
                entity_type="MatchProposal",
                entity_id=proposal.proposal_code,
                summary=f"{approver.role} approved proposal {proposal.proposal_code}.",
                details={"approval_id": approval_record.id, "remarks": cleaned_remarks},
            )
            student_recipients = [p.student for p in participants]
            transaction.on_commit(
                lambda: [
                    send_proposal_decision_email(
                        u, proposal, approved=True, approver=approver, remarks=cleaned_remarks
                    )
                    for u in student_recipients
                ]
            )
            return proposal
