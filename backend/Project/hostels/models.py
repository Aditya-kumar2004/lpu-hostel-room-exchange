from django.db import models
from django.conf import settings


class Hostel(models.Model):

    class GenderPolicy(models.TextChoices):
        BOYS = "BOYS", "Boys"
        GIRLS = "GIRLS", "Girls"
        COED = "COED", "Co-ed"

    name = models.CharField(max_length=100)
    code = models.CharField(max_length=20, unique=True)
    gender_policy = models.CharField(
        max_length=10,
        choices=GenderPolicy.choices,
        default=GenderPolicy.COED
    )
    address = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class Block(models.Model):

    hostel = models.ForeignKey(
        Hostel,
        on_delete=models.CASCADE,
        related_name="blocks"
    )
    name = models.CharField(max_length=100)
    code = models.CharField(max_length=20)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["hostel", "code"],
                name="unique_block_code_per_hostel"
            )
        ]

    def __str__(self):
        return f"{self.hostel.name} - {self.name}"


class Room(models.Model):

    class RoomType(models.TextChoices):
        SINGLE = "SINGLE", "Single"
        DOUBLE = "DOUBLE", "Double"
        TRIPLE = "TRIPLE", "Triple"
        SHARED = "SHARED", "Shared"

    block = models.ForeignKey(
        Block,
        on_delete=models.CASCADE,
        related_name="rooms"
    )
    room_number = models.CharField(max_length=20)
    floor = models.PositiveIntegerField(default=0)
    capacity = models.PositiveIntegerField(default=2)
    room_type = models.CharField(
        max_length=10,
        choices=RoomType.choices,
        default=RoomType.DOUBLE
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["block", "room_number"],
                name="unique_room_number_per_block"
            )
        ]

    def __str__(self):
        return f"{self.block.name} - Room {self.room_number}"


class RoomAllocation(models.Model):

    class AllocationStatus(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        COMPLETED = "COMPLETED", "Completed"
        CANCELLED = "CANCELLED", "Cancelled"

    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="room_allocations"
    )
    room = models.ForeignKey(
        Room,
        on_delete=models.PROTECT,
        related_name="allocations"
    )
    status = models.CharField(
        max_length=10,
        choices=AllocationStatus.choices,
        default=AllocationStatus.ACTIVE
    )
    allocated_at = models.DateTimeField(auto_now_add=True)
    released_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["student"],
                condition=models.Q(status="ACTIVE"),
                name="one_active_room_per_student"
            )
        ]

    def __str__(self):
        return f"{self.student.email} - {self.room}"
