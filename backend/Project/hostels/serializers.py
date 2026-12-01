from django.utils import timezone
from rest_framework import serializers

from .models import Block, Hostel, Room, RoomAllocation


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

    def validate(self, data):
        student = data.get("student", getattr(self.instance, "student", None))
        room = data.get("room", getattr(self.instance, "room", None))
        target_status = data.get(
            "status",
            getattr(self.instance, "status", RoomAllocation.AllocationStatus.ACTIVE),
        )

        if self.instance is not None and target_status != RoomAllocation.AllocationStatus.ACTIVE:
            return data

        if student.role != "STUDENT":
            raise serializers.ValidationError(
                {"student": "Only students can be allocated to a hostel room."}
            )

        if not room.is_active:
            raise serializers.ValidationError({"room": "This room is inactive."})

        student_qs = RoomAllocation.objects.filter(
            student=student,
            status=RoomAllocation.AllocationStatus.ACTIVE,
        )
        room_qs = RoomAllocation.objects.filter(
            room=room,
            status=RoomAllocation.AllocationStatus.ACTIVE,
        )
        if self.instance is not None:
            student_qs = student_qs.exclude(pk=self.instance.pk)
            room_qs = room_qs.exclude(pk=self.instance.pk)

        if student_qs.exists():
            raise serializers.ValidationError(
                {"student": "This student already has an active room allocation."}
            )

        if room_qs.count() >= room.capacity:
            raise serializers.ValidationError(
                {"room": "This room is already at full capacity."}
            )

        return data

    def create(self, validated_data):
        validated_data["status"] = RoomAllocation.AllocationStatus.ACTIVE
        return super().create(validated_data)

    def update(self, instance, validated_data):
        new_status = validated_data.get("status", instance.status)
        if (
            instance.status == RoomAllocation.AllocationStatus.ACTIVE
            and new_status != RoomAllocation.AllocationStatus.ACTIVE
            and not instance.released_at
        ):
            instance.released_at = timezone.now()
        return super().update(instance, validated_data)
