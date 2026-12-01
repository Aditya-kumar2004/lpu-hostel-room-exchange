from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from .models import Block, Hostel, Room, RoomAllocation
from .permissions import is_warden_only, warden_can_manage_hostel

User = get_user_model()


class HostelSerializer(serializers.ModelSerializer):

    class Meta:
        model = Hostel
        fields = [
            "id",
            "name",
            "code",
            "gender_policy",
            "address",
            "is_active",
            "created_at",
        ]
        read_only_fields = ("id", "created_at")


class BlockSerializer(serializers.ModelSerializer):

    hostel_name = serializers.CharField(source="hostel.name", read_only=True)
    hostel_code = serializers.CharField(source="hostel.code", read_only=True)

    class Meta:
        model = Block
        fields = [
            "id",
            "hostel",
            "hostel_name",
            "hostel_code",
            "name",
            "code",
        ]


class RoomSerializer(serializers.ModelSerializer):

    block_name = serializers.CharField(source="block.name", read_only=True)
    block_code = serializers.CharField(source="block.code", read_only=True)
    hostel_id = serializers.IntegerField(source="block.hostel_id", read_only=True)
    hostel_name = serializers.CharField(source="block.hostel.name", read_only=True)
    hostel_code = serializers.CharField(source="block.hostel.code", read_only=True)
    occupied_beds = serializers.SerializerMethodField()

    class Meta:
        model = Room
        fields = [
            "id",
            "block",
            "block_name",
            "block_code",
            "hostel_id",
            "hostel_name",
            "hostel_code",
            "room_number",
            "floor",
            "capacity",
            "occupied_beds",
            "room_type",
            "is_active",
        ]

    def get_occupied_beds(self, obj):
        if hasattr(obj, "occupied_beds_count"):
            return obj.occupied_beds_count
        return obj.allocations.filter(status=RoomAllocation.AllocationStatus.ACTIVE).count()


class RoomAllocationSerializer(serializers.ModelSerializer):

    student_email = serializers.EmailField(source="student.email", read_only=True)
    student_name = serializers.SerializerMethodField()
    student_reg_no = serializers.CharField(source="student.reg_no", read_only=True)
    room_number = serializers.CharField(source="room.room_number", read_only=True)
    room_type = serializers.CharField(source="room.get_room_type_display", read_only=True)
    block_name = serializers.CharField(source="room.block.name", read_only=True)
    hostel_code = serializers.CharField(source="room.block.hostel.code", read_only=True)

    class Meta:
        model = RoomAllocation
        fields = [
            "id",
            "student",
            "student_name",
            "student_email",
            "student_reg_no",
            "room",
            "room_number",
            "room_type",
            "block_name",
            "hostel_code",
            "status",
            "allocated_at",
            "released_at",
        ]
        read_only_fields = ("allocated_at", "released_at")

    def get_student_name(self, obj):
        full = f"{obj.student.first_name} {obj.student.last_name}".strip()
        return full or obj.student.email

    def _enforce_and_lock(self, student, room, target_status):
        request = self.context.get("request")
        actor = getattr(request, "user", None)
        use_lock = not transaction.get_autocommit()

        locked_student = (User.objects.select_for_update() if use_lock else User.objects).get(
            pk=student.pk
        )
        room_qs = Room.objects.select_related("block", "block__hostel")
        if use_lock:
            room_qs = room_qs.select_for_update()
        locked_room = room_qs.get(pk=room.pk)

        if actor is not None and is_warden_only(actor):
            if not warden_can_manage_hostel(actor, locked_room.block.hostel.code):
                raise PermissionDenied(
                    "Wardens can only manage allocations within their assigned hostel."
                )

        if self.instance is not None and target_status != RoomAllocation.AllocationStatus.ACTIVE:
            return

        if locked_student.role != "STUDENT":
            raise serializers.ValidationError(
                {"student": "Only students can be allocated to a hostel room."}
            )

        if not locked_room.is_active:
            raise serializers.ValidationError({"room": "This room is inactive."})

        student_alloc_qs = RoomAllocation.objects.filter(
            student=locked_student,
            status=RoomAllocation.AllocationStatus.ACTIVE,
        )
        room_alloc_qs = RoomAllocation.objects.filter(
            room=locked_room,
            status=RoomAllocation.AllocationStatus.ACTIVE,
        )
        if self.instance is not None:
            student_alloc_qs = student_alloc_qs.exclude(pk=self.instance.pk)
            room_alloc_qs = room_alloc_qs.exclude(pk=self.instance.pk)

        if student_alloc_qs.exists():
            raise serializers.ValidationError(
                {"student": "This student already has an active room allocation."}
            )

        if room_alloc_qs.count() >= locked_room.capacity:
            raise serializers.ValidationError(
                {"room": "This room is already at full capacity."}
            )

    def validate(self, data):
        student = data.get("student", getattr(self.instance, "student", None))
        room = data.get("room", getattr(self.instance, "room", None))
        target_status = data.get(
            "status",
            getattr(self.instance, "status", RoomAllocation.AllocationStatus.ACTIVE),
        )
        self._enforce_and_lock(student, room, target_status)
        return data

    def create(self, validated_data):
        with transaction.atomic():
            validated_data["status"] = RoomAllocation.AllocationStatus.ACTIVE
            self._enforce_and_lock(
                validated_data["student"],
                validated_data["room"],
                RoomAllocation.AllocationStatus.ACTIVE,
            )
            return super().create(validated_data)

    def update(self, instance, validated_data):
        with transaction.atomic():
            new_student = validated_data.get("student", instance.student)
            new_room = validated_data.get("room", instance.room)
            new_status = validated_data.get("status", instance.status)
            self._enforce_and_lock(new_student, new_room, new_status)
            if (
                instance.status == RoomAllocation.AllocationStatus.ACTIVE
                and new_status != RoomAllocation.AllocationStatus.ACTIVE
                and not instance.released_at
            ):
                instance.released_at = timezone.now()
            return super().update(instance, validated_data)
