from django.db import transaction
from django.db.models import Count, Q
from rest_framework import generics

from .models import Block, Hostel, Room, RoomAllocation
from .permissions import (
    IsAllocationManagerOrReadOnly,
    IsHostelAdminOrPublicRead,
    IsHostelAdminOrReadOnly,
    is_warden_only,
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


def _scope_for_warden(queryset, user, hostel_lookup):
    """Restrict non-superuser Wardens strictly to records in their assigned hostel."""
    if is_warden_only(user):
        assigned_hostel = (getattr(user, "hostel", "") or "").strip()
        if not assigned_hostel:
            return queryset.none()
        return queryset.filter(**{f"{hostel_lookup}__code__iexact": assigned_hostel})
    return queryset


class BlockListCreateView(generics.ListCreateAPIView):
    serializer_class = BlockSerializer
    permission_classes = [IsHostelAdminOrReadOnly]

    def get_queryset(self):
        queryset = _scope_for_warden(
            Block.objects.select_related("hostel").order_by("hostel__code", "code"),
            self.request.user,
            "hostel",
        )
        hostel_id = self.request.query_params.get("hostel")
        hostel_code = self.request.query_params.get("hostel_code")

        if hostel_id:
            queryset = queryset.filter(hostel_id=hostel_id)
        if hostel_code:
            queryset = queryset.filter(hostel__code__iexact=hostel_code)
        return queryset


class BlockDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = BlockSerializer
    permission_classes = [IsHostelAdminOrReadOnly]

    def get_queryset(self):
        return _scope_for_warden(Block.objects.select_related("hostel").all(), self.request.user, "hostel")


class RoomListCreateView(generics.ListCreateAPIView):
    serializer_class = RoomSerializer
    permission_classes = [IsHostelAdminOrReadOnly]

    def get_queryset(self):
        queryset = _scope_for_warden(
            Room.objects.select_related("block", "block__hostel")
            .annotate(
                occupied_beds_count=Count(
                    "allocations",
                    filter=Q(allocations__status=RoomAllocation.AllocationStatus.ACTIVE),
                )
            )
            .order_by("block__hostel__code", "block__code", "room_number"),
            self.request.user,
            "block__hostel",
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
    serializer_class = RoomSerializer
    permission_classes = [IsHostelAdminOrReadOnly]

    def get_queryset(self):
        return _scope_for_warden(
            Room.objects.select_related("block", "block__hostel").annotate(
                occupied_beds_count=Count(
                    "allocations",
                    filter=Q(allocations__status=RoomAllocation.AllocationStatus.ACTIVE),
                )
            ),
            self.request.user,
            "block__hostel",
        )


def _scope_allocations_for_user(queryset, user):
    if user.is_superuser or getattr(user, "role", None) in {"CHIEF_WARDEN", "HOSTEL_ADMIN"}:
        return queryset
    if is_warden_only(user):
        return _scope_for_warden(queryset, user, "room__block__hostel")
    return queryset.filter(student=user)


class RoomAllocationListCreateView(generics.ListCreateAPIView):
    serializer_class = RoomAllocationSerializer
    permission_classes = [IsAllocationManagerOrReadOnly]

    def get_queryset(self):
        queryset = _scope_allocations_for_user(
            RoomAllocation.objects.select_related(
                "student", "room", "room__block", "room__block__hostel"
            ).order_by("-allocated_at"),
            self.request.user,
        )

        status_filter = self.request.query_params.get("status")
        room_id = self.request.query_params.get("room")
        hostel_id = self.request.query_params.get("hostel")
        mine_only = (self.request.query_params.get("mine") or "").strip().lower()

        if mine_only in {"1", "true", "yes"}:
            queryset = queryset.filter(student=self.request.user)
        if status_filter:
            queryset = queryset.filter(status=status_filter.upper())
        if room_id:
            queryset = queryset.filter(room_id=room_id)
        if hostel_id:
            queryset = queryset.filter(room__block__hostel_id=hostel_id)
        return queryset

    def create(self, request, *args, **kwargs):
        with transaction.atomic():
            return super().create(request, *args, **kwargs)


class RoomAllocationDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = RoomAllocationSerializer
    permission_classes = [IsAllocationManagerOrReadOnly]

    def get_queryset(self):
        return _scope_allocations_for_user(
            RoomAllocation.objects.select_related(
                "student", "room", "room__block", "room__block__hostel"
            ),
            self.request.user,
        )

    def update(self, request, *args, **kwargs):
        with transaction.atomic():
            return super().update(request, *args, **kwargs)
