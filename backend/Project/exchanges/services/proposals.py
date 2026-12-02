from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from accounts.emails import run_email_task
from exchanges.emails import (
    send_proposal_cancelled_email,
    send_proposal_ready_for_approval_email,
)
from exchanges.models import (
    ExchangeRequest,
    MatchProposal,
    ProposalParticipant,
    TransferRecord,
)
from exchanges.services.audit import record_audit_log
from exchanges.services.matcher import expire_stale_exchanges
from hostels.models import RoomAllocation
from notifications.models import Notification
from policies.models import PolicyConfig, StudentStanding

User = get_user_model()


class ProposalWorkflowService:
    """Transactional multi-party proposal acceptance, rejection cascade, and approval routing."""

    @staticmethod
    def _verify_accepting_participant_eligibility(student, participant, policy):
        """Confirm student still has their allocated room and no new holds before accepting."""
        if not student.is_active or student.role != "STUDENT":
            raise ValidationError({"eligibility": ["Your student account is inactive or ineligible."]})

        alloc = (
            RoomAllocation.objects.select_related("room__block__hostel")
            .filter(student=student, status=RoomAllocation.AllocationStatus.ACTIVE)
            .first()
        )
        if alloc is None or alloc.room_id != participant.from_room_id:
            raise ValidationError(
                {
                    "eligibility": [
                        "Your active room allocation has changed since this proposal was generated."
                    ]
                }
            )

        standing = StudentStanding.for_student(student)
        if policy.require_fee_clearance and standing is not None:
            if not standing.fee_cleared or standing.outstanding_fee_amount > Decimal("0.00"):
                raise ValidationError(
                    {"eligibility": ["Fee clearance is pending; resolve dues before accepting."]}
                )
        if policy.require_no_disciplinary_hold and standing is not None and standing.has_disciplinary_hold:
            raise ValidationError(
                {"eligibility": ["An active disciplinary hold blocks proposal acceptance."]}
            )
        if standing is not None and standing.manual_block:
            raise ValidationError(
                {"eligibility": [standing.manual_block_reason or "Account has an administrative hold."]}
            )

        last_transfer_at = standing.last_transfer_at if standing else None
        latest_tr = (
            TransferRecord.objects.filter(student=student)
            .order_by("-transferred_at")
            .values_list("transferred_at", flat=True)
            .first()
        )
        if latest_tr and (last_transfer_at is None or latest_tr > last_transfer_at):
            last_transfer_at = latest_tr
        if policy.cooling_off_days > 0 and last_transfer_at is not None:
            if timezone.now() < last_transfer_at + timedelta(days=policy.cooling_off_days):
                raise ValidationError(
                    {"eligibility": ["Cooling-off period is currently active for your account."]}
                )

    @classmethod
    def respond(cls, *, proposal_id, student, accept, remarks=""):
        policy = PolicyConfig.get_active()
        # Persist expiry of overdue proposals before evaluating this response.
        expire_stale_exchanges(policy=policy)
        now = timezone.now()
        cleaned_remarks = (remarks or "").strip()

        with transaction.atomic():
            proposal = MatchProposal.objects.select_for_update().filter(pk=proposal_id).first()
            if proposal is None:
                raise NotFound("Match proposal not found.")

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
            my_part = next((p for p in participants if p.student_id == student.id), None)
            if my_part is None:
                raise PermissionDenied("You are not a participant in this match proposal.")

            if proposal.status == MatchProposal.ProposalStatus.EXPIRED:
                raise ValidationError(
                    {"detail": ["This proposal has expired and can no longer be modified."]}
                )
            if proposal.status != MatchProposal.ProposalStatus.PENDING_ACCEPTANCE:
                raise ValidationError(
                    {
                        "detail": [
                            f"This proposal is already {proposal.status} and cannot be changed."
                        ]
                    }
                )
            if my_part.response_status != ProposalParticipant.ResponseStatus.PENDING:
                raise ValidationError(
                    {
                        "detail": [
                            f"You have already responded ({my_part.response_status}) to this proposal."
                        ]
                    }
                )

            req_ids = sorted(p.exchange_request_id for p in participants)
            locked_reqs = list(
                ExchangeRequest.objects.select_for_update()
                .filter(pk__in=req_ids)
                .order_by("id")
            )

            if not accept:
                my_part.response_status = ProposalParticipant.ResponseStatus.DECLINED
                my_part.responded_at = now
                my_part.response_remarks = cleaned_remarks
                my_part.save(update_fields=["response_status", "responded_at", "response_remarks"])

                proposal.status = MatchProposal.ProposalStatus.CANCELLED
                proposal.updated_at = now
                proposal.save(update_fields=["status", "updated_at"])

                for req in locked_reqs:
                    if req.status == ExchangeRequest.RequestStatus.MATCHED:
                        req.status = (
                            ExchangeRequest.RequestStatus.OPEN
                            if req.expires_at is None or req.expires_at > now
                            else ExchangeRequest.RequestStatus.EXPIRED
                        )
                        req.updated_at = now
                        req.save(update_fields=["status", "updated_at"])

                decliner_name = f"{student.first_name} {student.last_name}".strip() or student.email
                reason_msg = (
                    f"{decliner_name} declined the match proposal."
                    + (f" Remark: {cleaned_remarks}" if cleaned_remarks else "")
                )
                peer_notifications = [
                    Notification(
                        recipient=p.student,
                        category=Notification.Category.EXCHANGE_MATCH,
                        title=f"Proposal Cancelled ({proposal.proposal_code})",
                        message=(
                            f"{reason_msg} No room allocation changed, and valid open requests "
                            f"were returned to the matching pool."
                        ),
                    )
                    for p in participants
                    if p.student_id != student.id
                ]
                if peer_notifications:
                    Notification.objects.bulk_create(peer_notifications)

                record_audit_log(
                    actor=student,
                    action="PROPOSAL_DECLINED",
                    entity_type="MatchProposal",
                    entity_id=proposal.proposal_code,
                    summary=f"Proposal {proposal.proposal_code} cancelled after decline by {student.email}.",
                    details={"remarks": cleaned_remarks, "participant_id": my_part.id},
                )

                peer_students = [p.student for p in participants if p.student_id != student.id]
                transaction.on_commit(
                    lambda: run_email_task(
                        lambda: [
                            send_proposal_cancelled_email(peer, proposal, reason_msg)
                            for peer in peer_students
                        ]
                    )
                )
                return proposal

            # ACCEPT FLOW
            cls._verify_accepting_participant_eligibility(student, my_part, policy)

            my_part.response_status = ProposalParticipant.ResponseStatus.ACCEPTED
            my_part.responded_at = now
            my_part.response_remarks = cleaned_remarks
            my_part.save(update_fields=["response_status", "responded_at", "response_remarks"])

            record_audit_log(
                actor=student,
                action="PARTICIPANT_ACCEPTED",
                entity_type="MatchProposal",
                entity_id=proposal.proposal_code,
                summary=f"{student.email} accepted proposal {proposal.proposal_code}.",
                details={"sequence_order": my_part.sequence_order, "remarks": cleaned_remarks},
            )

            all_accepted = all(
                p.response_status == ProposalParticipant.ResponseStatus.ACCEPTED for p in participants
            )
            if all_accepted:
                next_status = (
                    MatchProposal.ProposalStatus.PENDING_CHIEF_WARDEN_APPROVAL
                    if proposal.is_cross_hostel
                    else MatchProposal.ProposalStatus.PENDING_WARDEN_APPROVAL
                )
                proposal.status = next_status
                proposal.all_accepted_at = now
                proposal.updated_at = now
                proposal.save(update_fields=["status", "all_accepted_at", "updated_at"])

                ExchangeRequest.objects.filter(pk__in=req_ids).update(
                    status=ExchangeRequest.RequestStatus.PENDING_APPROVAL,
                    updated_at=now,
                )

                hostel_code = participants[0].from_room.block.hostel.code
                if proposal.is_cross_hostel:
                    approvers = list(
                        User.objects.filter(role="CHIEF_WARDEN", is_active=True).order_by("id")
                    )
                    stage_label = "Chief Warden Cross-Hostel Approval"
                else:
                    approvers = list(
                        User.objects.filter(
                            role="WARDEN",
                            hostel__iexact=hostel_code,
                            is_active=True,
                        ).order_by("id")
                    )
                    stage_label = f"Warden Approval ({hostel_code})"

                student_names = ", ".join(
                    f"{p.student.first_name} {p.student.last_name}".strip() or p.student.email
                    for p in participants
                )
                req_codes = ", ".join(p.exchange_request.request_code for p in participants)

                notifs = [
                    Notification(
                        recipient=p.student,
                        category=Notification.Category.EXCHANGE_APPROVAL,
                        title=f"All Accepted — {proposal.proposal_code}",
                        message=(
                            f"All {len(participants)} participants accepted proposal {proposal.proposal_code}. "
                            f"Routed to {stage_label}."
                        ),
                    )
                    for p in participants
                ]
                notifs.extend(
                    Notification(
                        recipient=staff,
                        category=Notification.Category.EXCHANGE_APPROVAL,
                        title=f"Approval Needed — {proposal.proposal_code}",
                        message=(
                            f"All participants ({student_names}) accepted {proposal.get_proposal_type_display()} "
                            f"{proposal.proposal_code} ({req_codes}). Review and approve or reject in your queue."
                        ),
                    )
                    for staff in approvers
                )
                Notification.objects.bulk_create(notifs)

                record_audit_log(
                    actor=student,
                    action="PROPOSAL_READY_FOR_APPROVAL",
                    entity_type="MatchProposal",
                    entity_id=proposal.proposal_code,
                    summary=f"All {len(participants)} participants accepted {proposal.proposal_code}; routed to {next_status}.",
                    details={"next_status": next_status, "is_cross_hostel": proposal.is_cross_hostel},
                )

                student_recipients = [p.student for p in participants]
                transaction.on_commit(
                    lambda: run_email_task(
                        lambda: (
                            [
                                send_proposal_ready_for_approval_email(u, proposal, is_staff=False)
                                for u in student_recipients
                            ],
                            [
                                send_proposal_ready_for_approval_email(u, proposal, is_staff=True)
                                for u in approvers
                            ],
                        )
                    )
                )

            return proposal
