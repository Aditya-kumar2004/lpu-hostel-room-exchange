from rest_framework.permissions import BasePermission, SAFE_METHODS

from hostels.models import RoomAllocation
from hostels.permissions import _has_role, is_warden_only, warden_can_manage_hostel


class IsAuthenticatedReadOrHostelAdmin(BasePermission):
    """Allow authenticated users to inspect active campus policy; only Hostel Admin can edit."""

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in SAFE_METHODS:
            return True
        return _has_role(request.user, {"HOSTEL_ADMIN"})


class IsStandingStaffManager(BasePermission):
    """Allow Hostel Admin, Chief Warden (read), and assigned-hostel Wardens to manage student standings."""

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in SAFE_METHODS:
            return _has_role(request.user, {"WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN"})
        return _has_role(request.user, {"WARDEN", "HOSTEL_ADMIN"})

    def has_object_permission(self, request, view, obj):
        if not is_warden_only(request.user):
            return True
        student = getattr(obj, "student", obj)
        active_alloc = (
            RoomAllocation.objects.select_related("room__block__hostel")
            .filter(student=student, status=RoomAllocation.AllocationStatus.ACTIVE)
            .first()
        )
        hostel_code = (
            active_alloc.room.block.hostel.code
            if active_alloc is not None
            else getattr(student, "hostel", "")
        )
        return warden_can_manage_hostel(request.user, hostel_code)
