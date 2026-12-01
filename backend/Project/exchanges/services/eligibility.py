from datetime import timedelta
from decimal import Decimal

from django.utils import timezone

from exchanges.models import ExchangeRequest, MatchProposal, ProposalParticipant, TransferRecord
from hostels.models import Hostel, RoomAllocation
from policies.models import PolicyConfig, StudentStanding


class EligibilityService:
    """Evaluates whether a student (and optional swap preference) meets campus exchange policy."""

    @staticmethod
    def hostels_compatible(policy, source_hostel, target_hostel):
        """Return True unless gender policy strictly forbids swaps between Boys and Girls hostels."""
        if not policy.enforce_gender_policy or not source_hostel or not target_hostel:
            return True
        g_src = source_hostel.gender_policy
        g_dst = target_hostel.gender_policy
        if (
            g_src == Hostel.GenderPolicy.COED
            or g_dst == Hostel.GenderPolicy.COED
            or g_src == g_dst
        ):
            return True
        return False

    @classmethod
    def evaluate(
        cls,
        *,
        student,
        policy=None,
        desired_room=None,
        preferred_hostel=None,
        preferred_block=None,
        preferred_room_type="",
        allow_cross_hostel=False,
        ignore_request_id=None,
    ):
        policy = policy or PolicyConfig.get_active()
        now = timezone.now()
        reasons = []
        checks = []

        def add_reason(code, title, message, meta=None):
            reasons.append(
                {
                    "code": code,
                    "title": title,
                    "message": message,
                    "meta": meta or {},
                }
            )

        def add_check(key, label, passed, detail):
            checks.append(
                {
                    "key": key,
                    "label": label,
                    "passed": bool(passed),
                    "detail": detail,
                }
            )

        # 1. Student account & role check
        is_student = bool(
            student is not None
            and getattr(student, "is_active", False)
            and getattr(student, "role", None) == "STUDENT"
        )
        if student is None or not getattr(student, "is_active", False):
            add_reason(
                "ACCOUNT_INACTIVE",
                "Inactive Account",
                "Your student account is inactive and cannot participate in exchanges.",
            )
            add_check("role", "Student Account", False, "Account is inactive.")
        elif getattr(student, "role", None) != "STUDENT":
            add_reason(
                "ROLE_INELIGIBLE",
                "Student Role Required",
                "Only accounts with the Student role may submit room exchange requests.",
            )
            add_check("role", "Student Account", False, f"Current role is {student.role}.")
        else:
            add_check("role", "Student Account", True, "Verified active student account.")

        # 2. Active room allocation check
        allocation = None
        if student is not None and getattr(student, "pk", None):
            allocation = (
                RoomAllocation.objects.select_related("room__block__hostel")
                .filter(student=student, status=RoomAllocation.AllocationStatus.ACTIVE)
                .first()
            )
        if allocation is None:
            add_reason(
                "NO_ACTIVE_ALLOCATION",
                "No Active Room Allocation",
                "An active PostgreSQL room allocation is required before submitting an exchange request.",
            )
            add_check(
                "allocation",
                "Active Room Allocation",
                False,
                "No active room allocation recorded yet.",
            )
        elif not allocation.room.is_active or not allocation.room.block.hostel.is_active:
            add_reason(
                "CURRENT_ROOM_INACTIVE",
                "Current Room Inactive",
                "Your currently assigned room or hostel is marked inactive by administration.",
            )
            add_check(
                "allocation",
                "Active Room Allocation",
                False,
                f"{allocation.room.block.hostel.code} Room {allocation.room.room_number} is inactive.",
            )
        else:
            add_check(
                "allocation",
                "Active Room Allocation",
                True,
                f"{allocation.room.block.hostel.code} · {allocation.room.block.name} · Room {allocation.room.room_number}",
            )

        # 3. Fee dues, disciplinary hold, and manual block checks
        standing = StudentStanding.for_student(student)
        if policy.require_fee_clearance:
            has_fee_due = bool(
                standing
                and (
                    not standing.fee_cleared
                    or standing.outstanding_fee_amount > Decimal("0.00")
                )
            )
            if has_fee_due:
                due = str(standing.outstanding_fee_amount)
                add_reason(
                    "FEE_DUES_PENDING",
                    "Fee Clearance Pending",
                    f"Hostel fee clearance is required before exchanging rooms (outstanding: INR {due}).",
                    {"outstanding_fee_amount": due},
                )
                add_check("fees", "Fee Clearance", False, f"Pending dues: INR {due}.")
            else:
                add_check("fees", "Fee Clearance", True, "All hostel fee dues cleared.")
        else:
            add_check("fees", "Fee Clearance", True, "Fee clearance check disabled by policy.")

        if policy.require_no_disciplinary_hold:
            has_disc = bool(standing and standing.has_disciplinary_hold)
            if has_disc:
                remark = standing.disciplinary_remarks.strip() or "Active disciplinary hold on record."
                add_reason("DISCIPLINARY_HOLD", "Disciplinary Hold", remark)
                add_check("disciplinary", "Disciplinary Record", False, remark)
            else:
                add_check("disciplinary", "Disciplinary Record", True, "No disciplinary holds.")
        else:
            add_check(
                "disciplinary",
                "Disciplinary Record",
                True,
                "Disciplinary hold check disabled by policy.",
            )

        if standing and standing.manual_block:
            block_msg = (
                standing.manual_block_reason.strip()
                or "Account temporarily blocked from room exchanges by hostel administration."
            )
            add_reason("MANUAL_HOLD", "Administrative Hold", block_msg)
            add_check("manual_hold", "Administrative Clearance", False, block_msg)

        # 4. Cooling-off period check (TransferRecord or manual last_transfer_at)
        cooling_off_until = None
        last_transfer_at = standing.last_transfer_at if standing else None
        if student is not None and getattr(student, "pk", None):
            latest_record_dt = (
                TransferRecord.objects.filter(student=student)
                .order_by("-transferred_at")
                .values_list("transferred_at", flat=True)
                .first()
            )
            if latest_record_dt and (last_transfer_at is None or latest_record_dt > last_transfer_at):
                last_transfer_at = latest_record_dt

        if policy.cooling_off_days > 0 and last_transfer_at is not None:
            cooling_off_until = last_transfer_at + timedelta(days=policy.cooling_off_days)
            if now < cooling_off_until:
                remaining_days = max(1, (cooling_off_until - now).days + (1 if (cooling_off_until - now).seconds > 0 else 0))
                add_reason(
                    "COOLING_OFF_ACTIVE",
                    "Cooling-Off Period Active",
                    f"You completed a transfer recently and must wait {remaining_days} more day(s) under the {policy.cooling_off_days}-day cooling-off policy.",
                    {
                        "cooling_off_days": policy.cooling_off_days,
                        "eligible_after": cooling_off_until.isoformat(),
                        "remaining_days": remaining_days,
                    },
                )
                add_check(
                    "cooling_off",
                    "Cooling-Off Period",
                    False,
                    f"Locked for {remaining_days} more day(s) ({policy.cooling_off_days}-day rule).",
                )
            else:
                add_check(
                    "cooling_off",
                    "Cooling-Off Period",
                    True,
                    f"Cooling-off period ({policy.cooling_off_days} days) satisfied.",
                )
        else:
            add_check(
                "cooling_off",
                "Cooling-Off Period",
                True,
                f"No recent transfer within {policy.cooling_off_days}-day window.",
            )

        # 5. Active request quota & active proposal participation checks
        active_request_count = 0
        has_active_proposal = False
        if student is not None and getattr(student, "pk", None):
            active_qs = ExchangeRequest.objects.filter(
                student=student,
                status__in=ExchangeRequest.ACTIVE_STATUSES,
            )
            if ignore_request_id is not None:
                active_qs = active_qs.exclude(pk=ignore_request_id)
            active_request_count = active_qs.count()

            has_active_proposal = ProposalParticipant.objects.filter(
                student=student,
                proposal__status__in=MatchProposal.ACTIVE_STATUSES,
                response_status__in=[
                    ProposalParticipant.ResponseStatus.PENDING,
                    ProposalParticipant.ResponseStatus.ACCEPTED,
                ],
            ).exists()

        if active_request_count >= policy.max_active_requests_per_student:
            add_reason(
                "MAX_ACTIVE_REQUESTS_REACHED",
                "Active Request Limit Reached",
                f"You already have {active_request_count} active exchange request(s); policy permits at most {policy.max_active_requests_per_student}.",
                {"limit": policy.max_active_requests_per_student, "active": active_request_count},
            )
            add_check(
                "quota",
                "Active Request Limit",
                False,
                f"{active_request_count}/{policy.max_active_requests_per_student} active requests used.",
            )
        else:
            add_check(
                "quota",
                "Active Request Limit",
                True,
                f"{active_request_count}/{policy.max_active_requests_per_student} active request slots used.",
            )

        if has_active_proposal:
            add_reason(
                "ACTIVE_PROPOSAL_EXISTS",
                "Active Match Proposal Pending",
                "Respond to or resolve your active match proposal before submitting another exchange.",
            )
            add_check(
                "proposal_lock",
                "Active Proposal Lock",
                False,
                "An active match proposal is pending your completion or approval.",
            )

        # 6. Optional target room / preference policy checks
        target_hostel = None
        target_room_type = preferred_room_type or ""
        if desired_room is not None:
            if not desired_room.is_active or not desired_room.block.hostel.is_active:
                add_reason(
                    "TARGET_ROOM_INACTIVE",
                    "Target Room Inactive",
                    "The selected target room or its hostel is currently inactive.",
                )
            if allocation is not None and desired_room.pk == allocation.room_id:
                add_reason(
                    "SAME_ROOM_REQUEST",
                    "Same Room Selected",
                    "Target room must differ from your currently assigned room.",
                )
            target_hostel = desired_room.block.hostel
            target_room_type = desired_room.room_type
        else:
            if preferred_block is not None:
                if preferred_hostel is not None and preferred_block.hostel_id != preferred_hostel.id:
                    add_reason(
                        "BLOCK_HOSTEL_MISMATCH",
                        "Block & Hostel Mismatch",
                        "Selected block does not belong to the chosen preferred hostel.",
                    )
                target_hostel = preferred_hostel or preferred_block.hostel
            elif preferred_hostel is not None:
                target_hostel = preferred_hostel

        if target_hostel is not None:
            if not target_hostel.is_active:
                add_reason(
                    "TARGET_HOSTEL_INACTIVE",
                    "Target Hostel Inactive",
                    f"Target hostel {target_hostel.code} is not active.",
                )
            if allocation is not None:
                source_hostel = allocation.room.block.hostel
                is_cross = target_hostel.pk != source_hostel.pk
                if is_cross and not policy.allow_cross_hostel_exchanges:
                    add_reason(
                        "CROSS_HOSTEL_POLICY_DISABLED",
                        "Cross-Hostel Exchanges Disabled",
                        "Cross-hostel exchanges are currently disabled in campus policy.",
                    )
                elif is_cross and not allow_cross_hostel:
                    add_reason(
                        "CROSS_HOSTEL_OPT_IN_REQUIRED",
                        "Cross-Hostel Opt-In Required",
                        "Enable cross-hostel exchange on your request to target a different hostel.",
                    )
                if not cls.hostels_compatible(policy, source_hostel, target_hostel):
                    add_reason(
                        "GENDER_POLICY_MISMATCH",
                        "Hostel Gender Policy Mismatch",
                        f"Swapping between {source_hostel.code} ({source_hostel.gender_policy}) and {target_hostel.code} ({target_hostel.gender_policy}) violates hostel gender policy.",
                    )
        elif allow_cross_hostel and not policy.allow_cross_hostel_exchanges:
            add_reason(
                "CROSS_HOSTEL_POLICY_DISABLED",
                "Cross-Hostel Exchanges Disabled",
                "Cross-hostel exchanges are currently disabled in campus policy.",
            )

        if (
            allocation is not None
            and policy.enforce_same_room_type
            and target_room_type
            and target_room_type != allocation.room.room_type
        ):
            add_reason(
                "ROOM_TYPE_MISMATCH",
                "Room Type Policy Mismatch",
                f"Campus policy currently requires same room-type exchanges ({allocation.room.room_type} required).",
            )

        return {
            "eligible": is_student and len(reasons) == 0,
            "reasons": reasons,
            "checks": checks,
            "active_allocation": (
                {
                    "id": allocation.id,
                    "room_id": allocation.room_id,
                    "room_number": allocation.room.room_number,
                    "room_type": allocation.room.room_type,
                    "block_id": allocation.room.block_id,
                    "block_name": allocation.room.block.name,
                    "hostel_id": allocation.room.block.hostel_id,
                    "hostel_code": allocation.room.block.hostel.code,
                    "hostel_name": allocation.room.block.hostel.name,
                    "gender_policy": allocation.room.block.hostel.gender_policy,
                }
                if allocation is not None
                else None
            ),
            "active_request_count": active_request_count,
            "has_active_proposal": has_active_proposal,
            "cooling_off_until": cooling_off_until.isoformat() if cooling_off_until else None,
            "standing": {
                "fee_cleared": standing.fee_cleared if standing else True,
                "outstanding_fee_amount": str(standing.outstanding_fee_amount) if standing else "0.00",
                "has_disciplinary_hold": standing.has_disciplinary_hold if standing else False,
                "disciplinary_remarks": standing.disciplinary_remarks if standing else "",
                "manual_block": standing.manual_block if standing else False,
                "manual_block_reason": standing.manual_block_reason if standing else "",
            },
            "policy_snapshot": {
                "max_chain_length": policy.max_chain_length,
                "allow_direct_swaps": policy.allow_direct_swaps,
                "cooling_off_days": policy.cooling_off_days,
                "proposal_validity_hours": policy.proposal_validity_hours,
                "request_validity_days": policy.request_validity_days,
                "max_active_requests_per_student": policy.max_active_requests_per_student,
                "require_fee_clearance": policy.require_fee_clearance,
                "require_no_disciplinary_hold": policy.require_no_disciplinary_hold,
                "allow_cross_hostel_exchanges": policy.allow_cross_hostel_exchanges,
                "enforce_gender_policy": policy.enforce_gender_policy,
                "enforce_same_room_type": policy.enforce_same_room_type,
            },
        }
