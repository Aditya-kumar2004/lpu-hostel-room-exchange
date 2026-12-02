from rest_framework import serializers

from hostels.models import Block, Hostel, Room, RoomAllocation
from policies.models import PolicyConfig
from .models import (
    ApprovalRecord,
    AuditLog,
    ExchangeRequest,
    MatchProposal,
    ProposalParticipant,
    TransferRecord,
)
from .services.eligibility import EligibilityService


def _room_summary(room):
    if room is None:
        return None
    return {
        "id": room.id,
        "room_number": room.room_number,
        "floor": room.floor,
        "room_type": room.room_type,
        "capacity": room.capacity,
        "block_id": room.block_id,
        "block_name": room.block.name,
        "block_code": room.block.code,
        "hostel_id": room.block.hostel_id,
        "hostel_code": room.block.hostel.code,
        "hostel_name": room.block.hostel.name,
        "gender_policy": room.block.hostel.gender_policy,
    }


class EligibilityCheckInputSerializer(serializers.Serializer):
    student_id = serializers.IntegerField(required=False, min_value=1)
    desired_room_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    preferred_hostel_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    preferred_block_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    preferred_room_type = serializers.ChoiceField(
        choices=Room.RoomType.choices,
        required=False,
        allow_blank=True,
        default="",
    )
    allow_cross_hostel = serializers.BooleanField(required=False, default=False)
    ignore_request_id = serializers.IntegerField(required=False, allow_null=True, min_value=1)


class ExchangeRequestSerializer(serializers.ModelSerializer):
    desired_room = serializers.PrimaryKeyRelatedField(
        queryset=Room.objects.select_related("block__hostel"),
        required=False,
        allow_null=True,
    )
    preferred_hostel = serializers.PrimaryKeyRelatedField(
        queryset=Hostel.objects.all(),
        required=False,
        allow_null=True,
    )
    preferred_block = serializers.PrimaryKeyRelatedField(
        queryset=Block.objects.select_related("hostel"),
        required=False,
        allow_null=True,
    )
    student_id = serializers.IntegerField(source="student.id", read_only=True)
    student_name = serializers.SerializerMethodField()
    student_email = serializers.EmailField(source="student.email", read_only=True)
    student_reg_no = serializers.CharField(source="student.reg_no", read_only=True)
    current_room_detail = serializers.SerializerMethodField()
    desired_room_detail = serializers.SerializerMethodField()
    preferred_hostel_detail = serializers.SerializerMethodField()
    preferred_block_detail = serializers.SerializerMethodField()
    active_proposal = serializers.SerializerMethodField()
    tracking = serializers.SerializerMethodField()

    class Meta:
        model = ExchangeRequest
        fields = [
            "id",
            "request_code",
            "status",
            "student_id",
            "student_name",
            "student_email",
            "student_reg_no",
            "current_room",
            "current_room_detail",
            "desired_room",
            "desired_room_detail",
            "preferred_hostel",
            "preferred_hostel_detail",
            "preferred_block",
            "preferred_block_detail",
            "preferred_room_type",
            "allow_cross_hostel",
            "reason",
            "is_eligible_snapshot",
            "eligibility_notes",
            "eligibility_checked_at",
            "expires_at",
            "active_proposal",
            "tracking",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "request_code",
            "status",
            "student_id",
            "student_name",
            "student_email",
            "student_reg_no",
            "current_room",
            "current_room_detail",
            "desired_room_detail",
            "preferred_hostel_detail",
            "preferred_block_detail",
            "is_eligible_snapshot",
            "eligibility_notes",
            "eligibility_checked_at",
            "expires_at",
            "active_proposal",
            "tracking",
            "created_at",
            "updated_at",
        ]

    def get_student_name(self, obj):
        full = f"{obj.student.first_name} {obj.student.last_name}".strip()
        return full or obj.student.email

    def get_current_room_detail(self, obj):
        return _room_summary(obj.current_room)

    def get_desired_room_detail(self, obj):
        summary = _room_summary(obj.desired_room)
        if summary is None:
            return None
        prefetched_allocs = getattr(obj.desired_room, "_prefetched_desired_active_allocs", None)
        if prefetched_allocs is not None:
            occupied = len(prefetched_allocs)
        else:
            occupied = RoomAllocation.objects.filter(
                room_id=obj.desired_room_id,
                status=RoomAllocation.AllocationStatus.ACTIVE,
            ).count()
        summary["occupied_beds"] = occupied
        summary["has_vacant_bed"] = occupied < obj.desired_room.capacity
        return summary

    def get_preferred_hostel_detail(self, obj):
        if obj.preferred_hostel is None:
            return None
        return {
            "id": obj.preferred_hostel.id,
            "code": obj.preferred_hostel.code,
            "name": obj.preferred_hostel.name,
            "gender_policy": obj.preferred_hostel.gender_policy,
        }

    def get_preferred_block_detail(self, obj):
        if obj.preferred_block is None:
            return None
        return {
            "id": obj.preferred_block.id,
            "code": obj.preferred_block.code,
            "name": obj.preferred_block.name,
            "hostel_id": obj.preferred_block.hostel_id,
            "hostel_code": obj.preferred_block.hostel.code,
        }

    def get_active_proposal(self, obj):
        prefetched = getattr(obj, "_prefetched_active_proposals", None)
        if prefetched is not None:
            part = prefetched[0] if prefetched else None
        else:
            part = (
                ProposalParticipant.objects.select_related("proposal")
                .filter(
                    exchange_request=obj,
                    proposal__status__in=MatchProposal.ACTIVE_STATUSES,
                )
                .first()
            )
        if part is None:
            return None
        return {
            "proposal_id": part.proposal_id,
            "proposal_code": part.proposal.proposal_code,
            "proposal_status": part.proposal.status,
            "proposal_type": part.proposal.proposal_type,
            "response_status": part.response_status,
        }

    def get_tracking(self, obj):
        prefetched = getattr(obj, "_prefetched_all_proposals", None)
        if prefetched is not None:
            parts = list(prefetched)
        else:
            parts = list(
                ProposalParticipant.objects.select_related("proposal", "to_room__block__hostel")
                .prefetch_related("proposal__approvals__approver")
                .filter(exchange_request=obj)
                .order_by("-id")
            )

        selected_part = next(
            (
                p
                for p in parts
                if p.proposal.status not in (MatchProposal.ProposalStatus.CANCELLED, MatchProposal.ProposalStatus.EXPIRED)
            ),
            parts[0] if parts else None,
        )
        proposal = selected_part.proposal if selected_part else None
        approval_rows = (
            sorted(proposal.approvals.all(), key=lambda a: (a.decided_at, a.id))
            if proposal is not None
            else []
        )
        warden_apv = next((a for a in approval_rows if a.approver_role == "WARDEN"), None)
        chief_apv = next((a for a in approval_rows if a.approver_role == "CHIEF_WARDEN"), None)

        def _apv_dict(apv):
            if apv is None:
                return None
            name = f"{apv.approver.first_name} {apv.approver.last_name}".strip() or apv.approver.email
            return {
                "approver_name": name,
                "approver_role": apv.approver_role,
                "decision": apv.decision,
                "remarks": apv.remarks,
                "decided_at": apv.decided_at,
            }

        prop_status = proposal.status if proposal else None
        if obj.status == ExchangeRequest.RequestStatus.APPROVED:
            stage = "APPROVED"
        elif obj.status == ExchangeRequest.RequestStatus.REJECTED:
            stage = "REJECTED"
        elif prop_status == MatchProposal.ProposalStatus.PENDING_CHIEF_WARDEN_APPROVAL:
            stage = "PENDING_CHIEF_WARDEN"
        elif prop_status == MatchProposal.ProposalStatus.PENDING_WARDEN_APPROVAL:
            stage = "PENDING_WARDEN"
        elif prop_status == MatchProposal.ProposalStatus.PENDING_ACCEPTANCE:
            stage = "PENDING_CONSENT"
        else:
            stage = obj.status

        return {
            "stage": stage,
            "proposal_code": proposal.proposal_code if proposal else None,
            "proposal_type": proposal.proposal_type if proposal else None,
            "proposal_status": prop_status,
            "warden_decision": _apv_dict(warden_apv),
            "chief_warden_decision": _apv_dict(chief_apv),
            "approvals": [_apv_dict(a) for a in approval_rows],
            "target_room_label": (
                f"{selected_part.to_room.block.hostel.code} Room {selected_part.to_room.room_number}"
                if selected_part and selected_part.to_room_id
                else None
            ),
        }

    def validate(self, attrs):
        request = self.context["request"]
        student = request.user
        instance = self.instance

        desired_room = attrs.get("desired_room", instance.desired_room if instance else None)
        preferred_hostel = attrs.get(
            "preferred_hostel", instance.preferred_hostel if instance else None
        )
        preferred_block = attrs.get(
            "preferred_block", instance.preferred_block if instance else None
        )
        preferred_room_type = attrs.get(
            "preferred_room_type", instance.preferred_room_type if instance else ""
        )
        allow_cross_hostel = attrs.get(
            "allow_cross_hostel", instance.allow_cross_hostel if instance else False
        )

        if (
            desired_room is None
            and preferred_hostel is None
            and preferred_block is None
            and not preferred_room_type
            and not allow_cross_hostel
        ):
            raise serializers.ValidationError(
                {
                    "non_field_errors": [
                        "Specify at least a desired room, preferred hostel/block, preferred room type, or cross-hostel preference."
                    ]
                }
            )

        # If a specific room is chosen, clear redundant coarse filters unless intentionally absent
        if desired_room is not None:
            attrs["preferred_hostel"] = desired_room.block.hostel
            attrs["preferred_block"] = desired_room.block
            if not preferred_room_type:
                attrs["preferred_room_type"] = desired_room.room_type
            preferred_hostel = desired_room.block.hostel
            preferred_block = desired_room.block

        policy = PolicyConfig.get_active()
        report = EligibilityService.evaluate(
            student=student,
            policy=policy,
            desired_room=desired_room,
            preferred_hostel=preferred_hostel,
            preferred_block=preferred_block,
            preferred_room_type=preferred_room_type,
            allow_cross_hostel=allow_cross_hostel,
            ignore_request_id=instance.id if instance else None,
        )
        if not report["eligible"]:
            raise serializers.ValidationError(
                {
                    "eligibility": [r["message"] for r in report["reasons"]],
                    "reasons": report["reasons"],
                }
            )

        self._eligibility_report = report
        self._policy = policy
        return attrs


class ProposalParticipantSerializer(serializers.ModelSerializer):
    student_name = serializers.SerializerMethodField()
    student_reg_no = serializers.CharField(source="student.reg_no", read_only=True)
    request_code = serializers.CharField(source="exchange_request.request_code", read_only=True)
    from_room_detail = serializers.SerializerMethodField()
    to_room_detail = serializers.SerializerMethodField()

    class Meta:
        model = ProposalParticipant
        fields = [
            "id",
            "sequence_order",
            "exchange_request",
            "request_code",
            "student",
            "student_name",
            "student_reg_no",
            "from_room",
            "from_room_detail",
            "to_room",
            "to_room_detail",
            "response_status",
            "responded_at",
            "response_remarks",
        ]

    def get_student_name(self, obj):
        full = f"{obj.student.first_name} {obj.student.last_name}".strip()
        return full or obj.student.email

    def get_from_room_detail(self, obj):
        return _room_summary(obj.from_room)

    def get_to_room_detail(self, obj):
        return _room_summary(obj.to_room)


class ApprovalRecordSerializer(serializers.ModelSerializer):
    proposal_code = serializers.CharField(source="proposal.proposal_code", read_only=True)
    proposal_type = serializers.CharField(source="proposal.proposal_type", read_only=True)
    proposal_status = serializers.CharField(source="proposal.status", read_only=True)
    is_cross_hostel = serializers.BooleanField(source="proposal.is_cross_hostel", read_only=True)
    approver_email = serializers.EmailField(source="approver.email", read_only=True)
    approver_name = serializers.SerializerMethodField()
    hostel_code = serializers.CharField(source="hostel.code", read_only=True, default="")
    request_codes = serializers.SerializerMethodField()
    participant_names = serializers.SerializerMethodField()

    class Meta:
        model = ApprovalRecord
        fields = [
            "id",
            "proposal",
            "proposal_code",
            "proposal_type",
            "proposal_status",
            "is_cross_hostel",
            "approver",
            "approver_email",
            "approver_name",
            "approver_role",
            "hostel",
            "hostel_code",
            "request_codes",
            "participant_names",
            "decision",
            "remarks",
            "decided_at",
        ]

    def get_approver_name(self, obj):
        full = f"{obj.approver.first_name} {obj.approver.last_name}".strip()
        return full or obj.approver.email

    def get_request_codes(self, obj):
        return [
            p.exchange_request.request_code
            for p in obj.proposal.participants.all()
            if p.exchange_request_id
        ]

    def get_participant_names(self, obj):
        return [
            f"{p.student.first_name} {p.student.last_name}".strip() or p.student.email
            for p in obj.proposal.participants.all()
        ]


class MatchProposalSerializer(serializers.ModelSerializer):
    participants = ProposalParticipantSerializer(many=True, read_only=True)
    approvals = ApprovalRecordSerializer(many=True, read_only=True)
    accepted_count = serializers.SerializerMethodField()
    total_participants = serializers.SerializerMethodField()

    class Meta:
        model = MatchProposal
        fields = [
            "id",
            "proposal_code",
            "proposal_type",
            "cycle_length",
            "is_cross_hostel",
            "status",
            "expires_at",
            "all_accepted_at",
            "approved_at",
            "executed_at",
            "created_at",
            "accepted_count",
            "total_participants",
            "participants",
            "approvals",
        ]

    def get_accepted_count(self, obj):
        return sum(
            1
            for p in obj.participants.all()
            if p.response_status == ProposalParticipant.ResponseStatus.ACCEPTED
        )

    def get_total_participants(self, obj):
        return len(list(obj.participants.all()))


class ProposalResponseInputSerializer(serializers.Serializer):
    remarks = serializers.CharField(required=False, allow_blank=True, max_length=500, default="")


class ApprovalDecisionInputSerializer(serializers.Serializer):
    remarks = serializers.CharField(required=True, allow_blank=False, max_length=600)

    def validate_remarks(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Decision remarks are required.")
        return cleaned


class TransferRecordSerializer(serializers.ModelSerializer):
    proposal_code = serializers.CharField(source="proposal.proposal_code", read_only=True)
    proposal_type = serializers.CharField(source="proposal.proposal_type", read_only=True)
    request_code = serializers.CharField(source="exchange_request.request_code", read_only=True, default="")
    student_name = serializers.SerializerMethodField()
    student_email = serializers.EmailField(source="student.email", read_only=True)
    student_reg_no = serializers.CharField(source="student.reg_no", read_only=True)
    approved_by_name = serializers.SerializerMethodField()
    approved_by_role = serializers.CharField(source="approved_by.role", read_only=True)
    from_room_detail = serializers.SerializerMethodField()
    to_room_detail = serializers.SerializerMethodField()

    class Meta:
        model = TransferRecord
        fields = [
            "id",
            "transfer_code",
            "proposal",
            "proposal_code",
            "proposal_type",
            "exchange_request",
            "request_code",
            "student",
            "student_name",
            "student_email",
            "student_reg_no",
            "from_room",
            "from_room_detail",
            "to_room",
            "to_room_detail",
            "approved_by",
            "approved_by_name",
            "approved_by_role",
            "approval_remarks",
            "transferred_at",
        ]

    def get_student_name(self, obj):
        full = f"{obj.student.first_name} {obj.student.last_name}".strip()
        return full or obj.student.email

    def get_approved_by_name(self, obj):
        full = f"{obj.approved_by.first_name} {obj.approved_by.last_name}".strip()
        return full or obj.approved_by.email

    def get_from_room_detail(self, obj):
        return _room_summary(obj.from_room)

    def get_to_room_detail(self, obj):
        return _room_summary(obj.to_room)


class AuditLogSerializer(serializers.ModelSerializer):
    actor_email = serializers.EmailField(source="actor.email", read_only=True)
    actor_name = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "actor_email",
            "actor_name",
            "actor_role",
            "action",
            "entity_type",
            "entity_id",
            "summary",
            "details",
            "created_at",
        ]

    def get_actor_name(self, obj):
        if obj.actor is None:
            return "System"
        full = f"{obj.actor.first_name} {obj.actor.last_name}".strip()
        return full or obj.actor.email
