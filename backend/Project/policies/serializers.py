from decimal import Decimal

from rest_framework import serializers

from hostels.models import RoomAllocation
from .models import PolicyConfig, StudentStanding


class PolicyConfigSerializer(serializers.ModelSerializer):
    updated_by_email = serializers.EmailField(source="updated_by.email", read_only=True)
    updated_by_name = serializers.SerializerMethodField()

    class Meta:
        model = PolicyConfig
        fields = [
            "id",
            "name",
            "is_active",
            "max_chain_length",
            "allow_direct_swaps",
            "cooling_off_days",
            "proposal_validity_hours",
            "request_validity_days",
            "max_active_requests_per_student",
            "require_fee_clearance",
            "require_no_disciplinary_hold",
            "allow_cross_hostel_exchanges",
            "enforce_gender_policy",
            "enforce_same_room_type",
            "auto_expire_stale_requests",
            "updated_by_email",
            "updated_by_name",
            "updated_at",
        ]
        read_only_fields = ["id", "is_active", "updated_by_email", "updated_by_name", "updated_at"]

    def get_updated_by_name(self, obj):
        if obj.updated_by is None:
            return ""
        full = f"{obj.updated_by.first_name} {obj.updated_by.last_name}".strip()
        return full or obj.updated_by.email

    def validate_max_chain_length(self, value):
        if value < 3 or value > 5:
            raise serializers.ValidationError("Maximum chain length must be between 3 and 5 participants.")
        return value


class StudentStandingSerializer(serializers.ModelSerializer):
    student_id = serializers.IntegerField(source="student.id", read_only=True)
    student_name = serializers.SerializerMethodField()
    student_email = serializers.EmailField(source="student.email", read_only=True)
    student_reg_no = serializers.CharField(source="student.reg_no", read_only=True)
    hostel = serializers.SerializerMethodField()
    room = serializers.SerializerMethodField()

    class Meta:
        model = StudentStanding
        fields = [
            "student_id",
            "student_name",
            "student_email",
            "student_reg_no",
            "hostel",
            "room",
            "fee_cleared",
            "outstanding_fee_amount",
            "has_disciplinary_hold",
            "disciplinary_remarks",
            "last_transfer_at",
            "manual_block",
            "manual_block_reason",
            "updated_at",
        ]
        read_only_fields = [
            "student_id",
            "student_name",
            "student_email",
            "student_reg_no",
            "hostel",
            "room",
            "updated_at",
        ]

    def _active_allocation(self, student):
        prefetched = getattr(student, "_prefetched_active_allocations", None)
        if prefetched is not None:
            return prefetched[0] if prefetched else None
        return (
            RoomAllocation.objects.select_related("room__block__hostel")
            .filter(student=student, status=RoomAllocation.AllocationStatus.ACTIVE)
            .first()
        )

    def get_student_name(self, obj):
        full = f"{obj.student.first_name} {obj.student.last_name}".strip()
        return full or obj.student.email

    def get_hostel(self, obj):
        alloc = self._active_allocation(obj.student)
        return alloc.room.block.hostel.code if alloc is not None else obj.student.hostel

    def get_room(self, obj):
        alloc = self._active_allocation(obj.student)
        return alloc.room.room_number if alloc is not None else obj.student.room

    def validate(self, attrs):
        fee_cleared_passed = "fee_cleared" in attrs
        outstanding_passed = "outstanding_fee_amount" in attrs

        if fee_cleared_passed and attrs["fee_cleared"]:
            outstanding = attrs.get("outstanding_fee_amount", Decimal("0.00"))
            if outstanding_passed and outstanding > Decimal("0.00"):
                raise serializers.ValidationError(
                    {"fee_cleared": "Cannot mark fee cleared while outstanding fee amount exceeds 0."}
                )
            attrs["outstanding_fee_amount"] = Decimal("0.00")
        elif outstanding_passed and attrs["outstanding_fee_amount"] > Decimal("0.00"):
            attrs["fee_cleared"] = False

        return attrs
