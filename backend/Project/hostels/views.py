from django.db.models import Count, Q
from rest_framework import generics

from .models import Block, Hostel, Room, RoomAllocation
from .permissions import (
    STAFF_READ_ROLES,
    IsAllocationManagerOrReadOnly,
    IsHostelAdminOrPublicRead,
    IsHostelAdminOrReadOnly,
)
from .serializers import (
    BlockSerializer,
    HostelSerializer,
    RoomAllocationSerializer,
    RoomSerializer,
)


def _parse_bool(value):
    if value is None:
        return None
    lowered = value.strip().lower()
    if lowered in ("true", "1", "yes"):
        return True
    if lowered in ("false", "0", "no"):
        return False
    return None


class HostelListCreateView(generics.ListCreateAPIView):
    serializer_class = HostelSerializer
    permission_classes = [IsHostelAdminOrPublicRead]

    def get_queryset(self):
        queryset = Hostel.objects.all().order_by("code")
        gender_policy = self.request.query_params.get("gender_policy")
        is_active = _parse_bool(self.request.query_params.get("is_active"))

        if gender_policy:
            queryset = queryset.filter(gender_policy=gender_policy.upper())
        if is_active is not None:
            queryset = queryset.filter(is_active=is_active)
        return queryset


class HostelDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Hostel.objects.all()
    serializer_class = HostelSerializer
    permission_classes = [IsHostelAdminOrReadOnly]


class BlockListCreateView(generics.ListCreateAPIView):
    serializer_class = BlockSerializer
    permission_classes = [IsHostelAdminOrReadOnly]

    def get_queryset(self):
        queryset = Block.objects.select_related("hostel").order_by("hostel__code", "code")
        hostel_id = self.request.query_params.get("hostel")
        hostel_code = self.request.query_params.get("hostel_code")

        if hostel_id:
            queryset = queryset.filter(hostel_id=hostel_id)
        if hostel_code:
            queryset = queryset.filter(hostel__code__iexact=hostel_code)
        return queryset


class BlockDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Block.objects.select_related("hostel").all()
    serializer_class = BlockSerializer
    permission_classes = [IsHostelAdminOrReadOnly]


class RoomListCreateView(generics.ListCreateAPIView):
    serializer_class = RoomSerializer
    permission_classes = [IsHostelAdminOrReadOnly]

    def get_queryset(self):
        queryset = (
            Room.objects.select_related("block", "block__hostel")
            .annotate(
                occupied_beds_count=Count(
                    "allocations",
                    filter=Q(allocations__status=RoomAllocation.AllocationStatus.ACTIVE),
                )
            )
            .order_by("block__hostel__code", "block__code", "room_number")
        )
        block_id = self.request.query_params.get("block")
        hostel_id = self.request.query_params.get("hostel")
        hostel_code = self.request.query_params.get("hostel_code")
        room_type = self.request.query_params.get("room_type")
        is_active = _parse_bool(self.request.query_params.get("is_active"))

        if block_id:
            queryset = queryset.filter(block_id=block_id)
        if hostel_id:
            queryset = queryset.filter(block__hostel_id=hostel_id)
        if hostel_code:
            queryset = queryset.filter(block__hostel__code__iexact=hostel_code)
        if room_type:
            queryset = queryset.filter(room_type=room_type.upper())
        if is_active is not None:
            queryset = queryset.filter(is_active=is_active)
        return queryset


class RoomDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Room.objects.select_related("block", "block__hostel").annotate(
        occupied_beds_count=Count(
            "allocations",
            filter=Q(allocations__status=RoomAllocation.AllocationStatus.ACTIVE),
        )
    )
    serializer_class = RoomSerializer
    permission_classes = [IsHostelAdminOrReadOnly]


class RoomAllocationListCreateView(generics.ListCreateAPIView):
    serializer_class = RoomAllocationSerializer
    permission_classes = [IsAllocationManagerOrReadOnly]

    def get_queryset(self):
        user = self.request.user
        queryset = RoomAllocation.objects.select_related(
            "student", "room", "room__block", "room__block__hostel"
        ).order_by("-allocated_at")

        if not (user.is_superuser or user.role in STAFF_READ_ROLES):
            queryset = queryset.filter(student=user)

        status_filter = self.request.query_params.get("status")
        room_id = self.request.query_params.get("room")
        hostel_id = self.request.query_params.get("hostel")

        if status_filter:
            queryset = queryset.filter(status=status_filter.upper())
        if room_id:
            queryset = queryset.filter(room_id=room_id)
        if hostel_id:
            queryset = queryset.filter(room__block__hostel_id=hostel_id)
        return queryset


class RoomAllocationDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = RoomAllocationSerializer
    permission_classes = [IsAllocationManagerOrReadOnly]

    def get_queryset(self):
        user = self.request.user
        queryset = RoomAllocation.objects.select_related(
            "student", "room", "room__block", "room__block__hostel"
        )
        if not (user.is_superuser or user.role in STAFF_READ_ROLES):
            return queryset.filter(student=user)
        return queryset
