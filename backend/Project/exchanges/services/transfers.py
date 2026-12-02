from collections import Counter
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Max, Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from exchanges.models import (
    TransferRecord,
    _generate_code,
)
from exchanges.services.audit import record_audit_log
from exchanges.services.eligibility import EligibilityService
from hostels.models import Room, RoomAllocation
from notifications.models import Notification
from policies.models import PolicyConfig, StudentStanding

User = get_user_model()


class TransferExecutionService:
    """Executes all-or-nothing PostgreSQL room allocation swaps with sorted select_for_update locks."""

    @classmethod
    def execute(cls, *, proposal, participants, approver, remarks="", now=None):
        """Atomically swap allocations for all participants and record permanent TransferRecords."""
        if not transaction.get_connection().in_atomic_block:
            raise RuntimeError("TransferExecutionService.execute must run inside transaction.atomic().")

        now = now or timezone.now()
        policy = PolicyConfig.get_active()
        student_ids = sorted({p.student_id for p in participants})
        room_ids = sorted({p.from_room_id for p in participants} | {p.to_room_id for p in participants})

        if len(student_ids) != len(participants):
            raise ValidationError({"detail": ["Proposal contains duplicate student participants."]})

        # Deterministic ascending primary-key lock order prevents database deadlocks.
        users_map = {
            u.id: u
            for u in User.objects.select_for_update().filter(pk__in=student_ids).order_by("id")
        }
        rooms_map = {
            r.id: r
            for r in Room.objects.select_for_update()
            .select_related("block__hostel")
            .filter(pk__in=room_ids)
            .order_by("id")
        }
        active_allocs = list(
            RoomAllocation.objects.select_for_update()
            .filter(
                Q(student_id__in=student_ids) | Q(room_id__in=room_ids),
                status=RoomAllocation.AllocationStatus.ACTIVE,
            )
            .order_by("id")
        )
        standings_map = {
            s.student_id: s
            for s in StudentStanding.objects.select_for_update()
            .filter(student_id__in=student_ids)
            .order_by("id")
        }
        last_transfer_map = {
            row["student_id"]: row["latest"]
            for row in TransferRecord.objects.filter(student_id__in=student_ids)
            .values("student_id")
            .annotate(latest=Max("transferred_at"))
        }

        # Complete validation before mutating any allocation row
        for rid in room_ids:
            room = rooms_map.get(rid)
            if room is None or not room.is_active or not room.block.hostel.is_active:
                raise ValidationError(
                    {"detail": [f"Target or source room #{rid} is inactive or missing."]}
                )

        alloc_by_student = {}
        occ_before = Counter()
        for alloc in active_allocs:
            occ_before[alloc.room_id] += 1
            if alloc.student_id in users_map:
                alloc_by_student[alloc.student_id] = alloc

        for p in participants:
            student = users_map.get(p.student_id)
            if student is None or not student.is_active or student.role != "STUDENT":
                raise ValidationError(
                    {"detail": [f"Participant {p.student_id} is inactive or not a Student."]}
                )
            alloc = alloc_by_student.get(student.id)
            if alloc is None or alloc.room_id != p.from_room_id:
                raise ValidationError(
                    {
                        "detail": [
                            f"Active allocation changed for {student.email}; transfer cannot proceed."
                        ]
                    }
                )
            src_room = rooms_map[p.from_room_id]
            dst_room = rooms_map[p.to_room_id]
            if src_room.id == dst_room.id:
                raise ValidationError({"detail": ["Invalid self-room move detected in swap cycle."]})
            if not EligibilityService.hostels_compatible(
                policy, src_room.block.hostel, dst_room.block.hostel
            ):
                raise ValidationError(
                    {
                        "detail": [
                            f"Gender policy incompatibility between {src_room.block.hostel.code} and {dst_room.block.hostel.code}."
                        ]
                    }
                )
            if policy.enforce_same_room_type and src_room.room_type != dst_room.room_type:
                raise ValidationError(
                    {
                        "detail": [
                            f"Same room-type policy violated for {student.email} ({src_room.room_type} -> {dst_room.room_type})."
                        ]
                    }
                )

            standing = standings_map.get(student.id)
            if policy.require_fee_clearance and standing is not None:
                if not standing.fee_cleared or standing.outstanding_fee_amount > Decimal("0.00"):
                    raise ValidationError(
                        {"detail": [f"Fee clearance missing for {student.email}."]}
                    )
            if policy.require_no_disciplinary_hold and standing is not None and standing.has_disciplinary_hold:
                raise ValidationError(
                    {"detail": [f"Disciplinary hold active for {student.email}."]}
                )
            if standing is not None and standing.manual_block:
                raise ValidationError(
                    {"detail": [f"Manual hold blocks transfer for {student.email}."]}
                )

            last_tr = last_transfer_map.get(student.id)
            if standing is not None and standing.last_transfer_at is not None:
                if last_tr is None or standing.last_transfer_at > last_tr:
                    last_tr = standing.last_transfer_at
            if policy.cooling_off_days > 0 and last_tr is not None:
                if now < last_tr + timedelta(days=policy.cooling_off_days):
                    raise ValidationError(
                        {"detail": [f"Cooling-off period is active for {student.email}."]}
                    )

        outgoing = Counter(p.from_room_id for p in participants)
        incoming = Counter(p.to_room_id for p in participants)
        for rid in room_ids:
            occ_after = occ_before[rid] - outgoing[rid] + incoming[rid]
            if occ_after < 0 or occ_after > rooms_map[rid].capacity:
                raise ValidationError(
                    {
                        "detail": [
                            f"Swap would exceed bed capacity for Room {rooms_map[rid].room_number} ({occ_after}/{rooms_map[rid].capacity})."
                        ]
                    }
                )

        # All-or-nothing allocation swap (release old ACTIVE rows before creating new ACTIVE rows).
        old_alloc_ids = sorted(alloc_by_student[sid].id for sid in student_ids)
        RoomAllocation.objects.filter(pk__in=old_alloc_ids).update(
            status=RoomAllocation.AllocationStatus.COMPLETED,
            released_at=now,
        )

        new_allocs = [
            RoomAllocation(
                student=users_map[p.student_id],
                room=rooms_map[p.to_room_id],
                status=RoomAllocation.AllocationStatus.ACTIVE,
            )
            for p in participants
        ]
        RoomAllocation.objects.bulk_create(new_allocs)

        approver_name = f"{approver.first_name} {approver.last_name}".strip() or approver.email
        approver_role_label = (
            "Chief Warden" if getattr(approver, "role", "") == "CHIEF_WARDEN" else "Hostel Warden"
        )
        transfer_records = []
        transfer_notifs = []
        for p in participants:
            student = users_map[p.student_id]
            student_name = f"{student.first_name} {student.last_name}".strip() or student.email
            src_room = rooms_map[p.from_room_id]
            dst_room = rooms_map[p.to_room_id]

            student.hostel = dst_room.block.hostel.code
            student.room = dst_room.room_number
            student.save(update_fields=["hostel", "room"])

            standing = standings_map.get(student.id)
            if standing is not None:
                standing.last_transfer_at = now
                standing.save(update_fields=["last_transfer_at", "updated_at"])
            else:
                StudentStanding.objects.create(student=student, last_transfer_at=now)

            tr_code = _generate_code("TRF")
            transfer_records.append(
                TransferRecord(
                    transfer_code=tr_code,
                    proposal=proposal,
                    exchange_request=p.exchange_request,
                    student=student,
                    from_room=src_room,
                    to_room=dst_room,
                    approved_by=approver,
                    approval_remarks=remarks,
                )
            )
            transfer_notifs.append(
                Notification(
                    recipient=student,
                    category=Notification.Category.EXCHANGE_TRANSFER,
                    title=f"Room Transfer Completed ({tr_code})",
                    message=(
                        f"{student_name} ({p.exchange_request.request_code}): room moved from "
                        f"{src_room.block.hostel.code} Room {src_room.room_number} to "
                        f"{dst_room.block.hostel.code} Room {dst_room.room_number} "
                        f"(approved by {approver_role_label} {approver_name}, {proposal.proposal_code})."
                    ),
                )
            )

        saved_transfers = TransferRecord.objects.bulk_create(transfer_records)
        Notification.objects.bulk_create(transfer_notifs)

        proposal.executed_at = now
        proposal.updated_at = now
        proposal.save(update_fields=["executed_at", "updated_at"])

        record_audit_log(
            actor=approver,
            action="TRANSFER_EXECUTED",
            entity_type="MatchProposal",
            entity_id=proposal.proposal_code,
            summary=f"Atomically swapped {len(saved_transfers)} room allocations for {proposal.proposal_code}.",
            details={
                "proposal_id": proposal.id,
                "transfer_codes": [t.transfer_code for t in saved_transfers],
                "room_ids": room_ids,
            },
        )
        return saved_transfers
