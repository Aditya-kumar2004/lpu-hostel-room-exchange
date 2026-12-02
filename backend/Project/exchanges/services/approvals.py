from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from accounts.emails import run_email_task
from exchanges.emails import (
    send_proposal_decision_email,
    send_proposal_escalated_email,
    send_request_rejected_email,
    send_warden_forwarded_email,
)
from exchanges.models import (
    ApprovalRecord,
    ExchangeRequest,
    MatchProposal,
    ProposalParticipant,
)
from exchanges.services.audit import record_audit_log
from exchanges.services.eligibility import EligibilityService
from exchanges.services.matcher import expire_stale_exchanges
from exchanges.services.transfers import TransferExecutionService
from hostels.models import Room, RoomAllocation
from hostels.permissions import is_warden_only, warden_can_manage_hostel
from notifications.models import Notification
from policies.models import PolicyConfig

User = get_user_model()


def _display_name(user):
    full = f"{user.first_name} {user.last_name}".strip()
    return full or user.email


def _involved_wardens(participants):
    hostel_codes = sorted(
        {
            p.from_room.block.hostel.code.upper()
            for p in participants
        }
        | {
            p.to_room.block.hostel.code.upper()
            for p in participants
        }
    )
    if not hostel_codes:
        return []
    query = Q()
    for code in hostel_codes:
        query |= Q(hostel__iexact=code)
    return list(User.objects.filter(role="WARDEN", is_active=True).filter(query).order_by("id"))


def _participants_summary(participants):
    req_codes = ", ".join(p.exchange_request.request_code for p in participants)
    student_names = ", ".join(_display_name(p.student) for p in participants)
    return req_codes, student_names


class ApprovalService:
    """Two-tier Warden -> Chief Warden approval, rejection, and escalation service."""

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
                    lambda: run_email_task(
                        lambda: (
                            [
                                send_proposal_escalated_email(
                                    cw, proposal, cleaned_remarks, is_staff=True
                                )
                                for cw in chief_wardens
                            ],
                            [
                                send_proposal_escalated_email(
                                    u, proposal, cleaned_remarks, is_staff=False
                                )
                                for u in student_recipients
                            ],
                        )
                    )
                )
                return proposal

            approver_name = _display_name(approver)
            role_label = "Chief Warden" if approver.role == "CHIEF_WARDEN" else "Hostel Warden"
            req_codes, student_names = _participants_summary(participants)

            if decision == ApprovalRecord.Decision.REJECTED:
                proposal.status = MatchProposal.ProposalStatus.REJECTED
                proposal.updated_at = now
                proposal.save(update_fields=["status", "updated_at"])

                ExchangeRequest.objects.filter(pk__in=req_ids).update(
                    status=ExchangeRequest.RequestStatus.REJECTED,
                    updated_at=now,
                )
                notifs = [
                    Notification(
                        recipient=p.student,
                        category=Notification.Category.EXCHANGE_APPROVAL,
                        title=f"Request Rejected ({p.exchange_request.request_code})",
                        message=(
                            f"Exchange request {p.exchange_request.request_code} for "
                            f"{_display_name(p.student)} ({proposal.proposal_code}) was rejected by "
                            f"{role_label} {approver_name}. Remarks: {cleaned_remarks}"
                        ),
                    )
                    for p in participants
                ]
                wardens_to_notify = (
                    _involved_wardens(participants) if approver.role == "CHIEF_WARDEN" else []
                )
                notifs.extend(
                    Notification(
                        recipient=warden,
                        category=Notification.Category.EXCHANGE_APPROVAL,
                        title=f"Chief Warden Rejected ({proposal.proposal_code})",
                        message=(
                            f"Exchange request(s) {req_codes} for {student_names} ({proposal.proposal_code}) "
                            f"were rejected by Chief Warden {approver_name}. Remarks: {cleaned_remarks}"
                        ),
                    )
                    for warden in wardens_to_notify
                )
                Notification.objects.bulk_create(notifs)
                record_audit_log(
                    actor=approver,
                    action="PROPOSAL_REJECTED",
                    entity_type="MatchProposal",
                    entity_id=proposal.proposal_code,
                    summary=f"{approver.role} rejected proposal {proposal.proposal_code}.",
                    details={"approval_id": approval_record.id, "remarks": cleaned_remarks},
                )
                recipients = [p.student for p in participants] + wardens_to_notify
                transaction.on_commit(
                    lambda: run_email_task(
                        lambda: [
                            send_proposal_decision_email(
                                u,
                                proposal,
                                approved=False,
                                approver=approver,
                                remarks=cleaned_remarks,
                                participants=participants,
                            )
                            for u in recipients
                        ]
                    )
                )
                return proposal

            # Stage 1: Same-hostel Warden approval forwards to Chief Warden for final approval
            if approver.role == "WARDEN":
                proposal.status = MatchProposal.ProposalStatus.PENDING_CHIEF_WARDEN_APPROVAL
                proposal.updated_at = now
                proposal.save(update_fields=["status", "updated_at"])

                chief_wardens = list(
                    User.objects.filter(role="CHIEF_WARDEN", is_active=True).order_by("id")
                )
                hostel_code = hostel_obj.code if hostel_obj else (approver.hostel or "")
                notifs = [
                    Notification(
                        recipient=cw,
                        category=Notification.Category.EXCHANGE_APPROVAL,
                        title=f"Warden Approved — Final Review ({proposal.proposal_code})",
                        message=(
                            f"Warden {approver_name} ({hostel_code}) approved {req_codes} for "
                            f"{student_names} ({proposal.proposal_code}) and forwarded it for Chief Warden "
                            f"final approval. Remarks: {cleaned_remarks}"
                        ),
                    )
                    for cw in chief_wardens
                ]
                notifs.extend(
                    Notification(
                        recipient=p.student,
                        category=Notification.Category.EXCHANGE_APPROVAL,
                        title=f"Warden Approved ({p.exchange_request.request_code})",
                        message=(
                            f"Your exchange request {p.exchange_request.request_code} for "
                            f"{_display_name(p.student)} (Room {p.from_room.room_number} -> "
                            f"{p.to_room.room_number}) was approved by Warden {approver_name} and "
                            f"forwarded to the Chief Warden for final approval. Remarks: {cleaned_remarks}"
                        ),
                    )
                    for p in participants
                )
                Notification.objects.bulk_create(notifs)
                record_audit_log(
                    actor=approver,
                    action="PROPOSAL_WARDEN_APPROVED",
                    entity_type="MatchProposal",
                    entity_id=proposal.proposal_code,
                    summary=f"Warden {approver_name} approved {proposal.proposal_code} and forwarded to Chief Warden.",
                    details={"approval_id": approval_record.id, "remarks": cleaned_remarks},
                )
                student_recipients = [p.student for p in participants]
                transaction.on_commit(
                    lambda: run_email_task(
                        lambda: (
                            [
                                send_warden_forwarded_email(
                                    cw,
                                    proposal,
                                    approver,
                                    cleaned_remarks,
                                    is_staff=True,
                                    participants=participants,
                                )
                                for cw in chief_wardens
                            ],
                            [
                                send_warden_forwarded_email(
                                    u,
                                    proposal,
                                    approver,
                                    cleaned_remarks,
                                    is_staff=False,
                                    participants=participants,
                                )
                                for u in student_recipients
                            ],
                        )
                    )
                )
                return proposal

            # Stage 2: Chief Warden Final Approval -> Atomic room swap + permanent TransferRecord execution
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
            wardens_to_notify = _involved_wardens(participants)
            approval_notifs = [
                Notification(
                    recipient=p.student,
                    category=Notification.Category.EXCHANGE_APPROVAL,
                    title=f"Request Approved by Chief Warden ({p.exchange_request.request_code})",
                    message=(
                        f"Your exchange request {p.exchange_request.request_code} for "
                        f"{_display_name(p.student)} has been approved by Chief Warden {approver_name}. "
                        f"Your portal room is now updated to {p.to_room.block.hostel.code} Room "
                        f"{p.to_room.room_number}. Remarks: {cleaned_remarks}"
                    ),
                )
                for p in participants
            ]
            approval_notifs.extend(
                Notification(
                    recipient=warden,
                    category=Notification.Category.EXCHANGE_APPROVAL,
                    title=f"Chief Warden Approved ({proposal.proposal_code})",
                    message=(
                        f"Exchange request(s) {req_codes} for {student_names} ({proposal.proposal_code}) "
                        f"were approved by Chief Warden {approver_name}. Room swap executed. "
                        f"Remarks: {cleaned_remarks}"
                    ),
                )
                for warden in wardens_to_notify
            )
            Notification.objects.bulk_create(approval_notifs)
            record_audit_log(
                actor=approver,
                action="PROPOSAL_APPROVED",
                entity_type="MatchProposal",
                entity_id=proposal.proposal_code,
                summary=f"{approver.role} approved proposal {proposal.proposal_code}.",
                details={"approval_id": approval_record.id, "remarks": cleaned_remarks},
            )
            recipients = [p.student for p in participants] + wardens_to_notify
            transaction.on_commit(
                lambda: run_email_task(
                    lambda: [
                        send_proposal_decision_email(
                            u,
                            proposal,
                            approved=True,
                            approver=approver,
                            remarks=cleaned_remarks,
                            participants=participants,
                        )
                        for u in recipients
                    ]
                )
            )
            return proposal

    @classmethod
    def reject_open_request(cls, *, request_id, actor, remarks):
        """Allow the assigned Warden or Chief Warden to reject an unmatched OPEN exchange request."""
        role = getattr(actor, "role", None)
        if role not in ("WARDEN", "CHIEF_WARDEN"):
            raise PermissionDenied("Only Wardens and Chief Wardens can reject exchange requests.")

        cleaned_remarks = (remarks or "").strip()
        if not cleaned_remarks:
            raise ValidationError({"remarks": ["Decision remarks are required."]})

        now = timezone.now()
        with transaction.atomic():
            locked_req = ExchangeRequest.objects.select_for_update().filter(pk=request_id).first()
            if locked_req is None:
                raise NotFound("Exchange request not found.")
            req = (
                ExchangeRequest.objects.select_related(
                    "student",
                    "current_room__block__hostel",
                    "desired_room__block__hostel",
                    "preferred_hostel",
                    "preferred_block__hostel",
                )
                .get(pk=locked_req.pk)
            )

            if is_warden_only(actor):
                touched_hostels = {req.current_room.block.hostel.code}
                if req.desired_room_id:
                    touched_hostels.add(req.desired_room.block.hostel.code)
                if req.preferred_hostel_id:
                    touched_hostels.add(req.preferred_hostel.code)
                if req.preferred_block_id:
                    touched_hostels.add(req.preferred_block.hostel.code)
                if not any(warden_can_manage_hostel(actor, code) for code in touched_hostels):
                    raise PermissionDenied(
                        "Wardens can only reject open requests involving their assigned hostel."
                    )

            if req.status != ExchangeRequest.RequestStatus.OPEN:
                raise ValidationError(
                    {"detail": [f"Only OPEN requests can be rejected directly (status: {req.status})."]}
                )

            req.status = ExchangeRequest.RequestStatus.REJECTED
            req.updated_at = now
            req.save(update_fields=["status", "updated_at"])

            actor_name = _display_name(actor)
            role_label = "Chief Warden" if role == "CHIEF_WARDEN" else "Hostel Warden"
            student_name = _display_name(req.student)
            Notification.objects.create(
                recipient=req.student,
                category=Notification.Category.EXCHANGE_APPROVAL,
                title=f"Request Rejected ({req.request_code})",
                message=(
                    f"Your exchange request {req.request_code} ({student_name}) was rejected by "
                    f"{role_label} {actor_name}. Remarks: {cleaned_remarks}"
                ),
            )
            record_audit_log(
                actor=actor,
                action="REQUEST_REJECTED",
                entity_type="ExchangeRequest",
                entity_id=req.request_code,
                summary=f"{role_label} {actor_name} rejected open request {req.request_code}.",
                details={"request_id": req.id, "remarks": cleaned_remarks},
            )
            transaction.on_commit(
                lambda: run_email_task(
                    lambda: send_request_rejected_email(req.student, req, actor, cleaned_remarks)
                )
            )
            return req

    @classmethod
    def approve_open_request(cls, *, request_id, actor, remarks):
        """Stage-1 Warden approval of an OPEN request targeting a vacant desired room -> Chief Warden."""
        expire_stale_exchanges()
        role = getattr(actor, "role", None)
        if role != "WARDEN":
            raise PermissionDenied(
                "Only the Hostel Warden can perform Stage-1 approval to forward an open request."
            )

        cleaned_remarks = (remarks or "").strip()
        if not cleaned_remarks:
            raise ValidationError({"remarks": ["Decision remarks are required."]})

        policy = PolicyConfig.get_active()
        now = timezone.now()
        with transaction.atomic():
            locked_req = ExchangeRequest.objects.select_for_update().filter(pk=request_id).first()
            if locked_req is None:
                raise NotFound("Exchange request not found.")
            req = (
                ExchangeRequest.objects.select_related(
                    "student",
                    "current_room__block__hostel",
                    "desired_room__block__hostel",
                )
                .get(pk=locked_req.pk)
            )

            src_hostel = req.current_room.block.hostel
            if not warden_can_manage_hostel(actor, src_hostel.code):
                raise PermissionDenied(
                    "Only the Warden assigned to the student's current hostel can approve and forward this request."
                )

            if req.status != ExchangeRequest.RequestStatus.OPEN:
                raise ValidationError(
                    {"detail": [f"Only OPEN requests can be forwarded directly (current status: {req.status})."]}
                )
            if req.desired_room_id is None:
                raise ValidationError(
                    {
                        "detail": [
                            "Direct Warden approval requires a specific desired room with a vacant bed; "
                            "general preferences must match with a peer swap cycle."
                        ]
                    }
                )
            if ProposalParticipant.objects.filter(
                student=req.student,
                proposal__status__in=MatchProposal.ACTIVE_STATUSES,
            ).exists():
                raise ValidationError(
                    {"detail": ["Student already belongs to an active match proposal."]}
                )

            # Lock student row and involved rooms in deterministic PK order.
            User.objects.select_for_update().get(pk=req.student_id)
            room_ids = sorted({req.current_room_id, req.desired_room_id})
            rooms_map = {
                r.id: r
                for r in Room.objects.select_for_update()
                .select_related("block__hostel")
                .filter(pk__in=room_ids)
                .order_by("id")
            }
            dst_room = rooms_map.get(req.desired_room_id)
            if dst_room is None or not dst_room.is_active or not dst_room.block.hostel.is_active:
                raise ValidationError({"detail": ["Target desired room is inactive or missing."]})

            occ_count = len(
                list(
                    RoomAllocation.objects.select_for_update()
                    .filter(room_id=dst_room.id, status=RoomAllocation.AllocationStatus.ACTIVE)
                    .values_list("id", flat=True)
                )
            )
            if occ_count >= dst_room.capacity:
                raise ValidationError(
                    {
                        "detail": [
                            f"Room {dst_room.room_number} is currently full ({occ_count}/{dst_room.capacity} beds); "
                            "awaiting a peer exchange request to swap out."
                        ]
                    }
                )

            report = EligibilityService.evaluate(
                student=req.student,
                policy=policy,
                desired_room=dst_room,
                preferred_hostel=dst_room.block.hostel,
                preferred_block=dst_room.block,
                preferred_room_type=req.preferred_room_type or dst_room.room_type,
                allow_cross_hostel=bool(
                    req.allow_cross_hostel or src_hostel.id != dst_room.block.hostel_id
                ),
                ignore_request_id=req.id,
            )
            if not report["eligible"]:
                raise ValidationError(
                    {
                        "detail": [r["message"] for r in report["reasons"]],
                    }
                )

            is_cross = src_hostel.id != dst_room.block.hostel_id
            proposal = MatchProposal.objects.create(
                proposal_type=MatchProposal.ProposalType.VACANT,
                cycle_length=1,
                is_cross_hostel=is_cross,
                cycle_signature=f"VACANT:{req.id}",
                status=MatchProposal.ProposalStatus.PENDING_CHIEF_WARDEN_APPROVAL,
                expires_at=now + timedelta(hours=policy.proposal_validity_hours),
                all_accepted_at=now,
                created_by=actor,
            )
            part = ProposalParticipant.objects.create(
                proposal=proposal,
                exchange_request=req,
                student=req.student,
                sequence_order=0,
                from_room=req.current_room,
                to_room=dst_room,
                response_status=ProposalParticipant.ResponseStatus.ACCEPTED,
                responded_at=now,
                response_remarks="Student request confirmed for direct vacant-bed move.",
            )
            approval_record = ApprovalRecord.objects.create(
                proposal=proposal,
                approver=actor,
                approver_role=actor.role,
                hostel=src_hostel,
                decision=ApprovalRecord.Decision.APPROVED,
                remarks=cleaned_remarks,
            )

            req.status = ExchangeRequest.RequestStatus.PENDING_APPROVAL
            req.updated_at = now
            req.save(update_fields=["status", "updated_at"])

            warden_name = _display_name(actor)
            student_name = _display_name(req.student)
            chief_wardens = list(
                User.objects.filter(role="CHIEF_WARDEN", is_active=True).order_by("id")
            )
            notifs = [
                Notification(
                    recipient=cw,
                    category=Notification.Category.EXCHANGE_APPROVAL,
                    title=f"Warden Approved — Final Review ({proposal.proposal_code})",
                    message=(
                        f"Warden {warden_name} ({src_hostel.code}) approved {req.request_code} for "
                        f"{student_name} ({src_hostel.code} Room {req.current_room.room_number} -> "
                        f"{dst_room.block.hostel.code} Room {dst_room.room_number}) and forwarded it "
                        f"for Chief Warden final approval. Remarks: {cleaned_remarks}"
                    ),
                )
                for cw in chief_wardens
            ]
            notifs.append(
                Notification(
                    recipient=req.student,
                    category=Notification.Category.EXCHANGE_APPROVAL,
                    title=f"Warden Approved ({req.request_code})",
                    message=(
                        f"Your exchange request {req.request_code} for {student_name} "
                        f"(Room {req.current_room.room_number} -> {dst_room.block.hostel.code} "
                        f"Room {dst_room.room_number}) was approved by Warden {warden_name} and "
                        f"forwarded to the Chief Warden for final approval. Remarks: {cleaned_remarks}"
                    ),
                )
            )
            Notification.objects.bulk_create(notifs)

            record_audit_log(
                actor=actor,
                action="REQUEST_WARDEN_APPROVED_VACANT",
                entity_type="MatchProposal",
                entity_id=proposal.proposal_code,
                summary=(
                    f"Warden {warden_name} approved open request {req.request_code} and forwarded "
                    f"{proposal.proposal_code} to Chief Warden."
                )[:255],
                details={
                    "approval_id": approval_record.id,
                    "request_id": req.id,
                    "remarks": cleaned_remarks,
                },
            )
            participants = [part]
            transaction.on_commit(
                lambda: run_email_task(
                    lambda: (
                        [
                            send_warden_forwarded_email(
                                cw,
                                proposal,
                                actor,
                                cleaned_remarks,
                                is_staff=True,
                                participants=participants,
                            )
                            for cw in chief_wardens
                        ],
                        send_warden_forwarded_email(
                            req.student,
                            proposal,
                            actor,
                            cleaned_remarks,
                            is_staff=False,
                            participants=participants,
                        ),
                    )
                )
            )
            return req
