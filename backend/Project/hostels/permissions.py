from rest_framework.permissions import BasePermission, SAFE_METHODS


STAFF_READ_ROLES = {"WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN"}
HOSTEL_ADMIN_ROLES = {"HOSTEL_ADMIN", "CHIEF_WARDEN"}
ALLOCATION_MANAGE_ROLES = {"WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN"}


def _has_role(user, allowed_roles):
    return bool(
        user
        and user.is_authenticated
        and (user.is_superuser or getattr(user, "role", None) in allowed_roles)
    )


def is_warden_only(user):
    """Return True for non-superuser Wardens who are scoped to one assigned hostel."""
    return bool(
        user
        and user.is_authenticated
        and not user.is_superuser
        and getattr(user, "role", None) == "WARDEN"
    )


def warden_can_manage_hostel(user, hostel_code):
    """Check whether a Warden's assigned hostel matches the target hostel code."""
    assigned = (getattr(user, "hostel", "") or "").strip().upper()
    target = (hostel_code or "").strip().upper()
    return bool(assigned and target and assigned == target)


class IsHostelAdminOrPublicRead(BasePermission):
    """Allow anyone to read active hostels (e.g. signup dropdown); only admins can modify."""

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return _has_role(request.user, HOSTEL_ADMIN_ROLES)


class IsHostelAdminOrReadOnly(BasePermission):
    """Allow authenticated users to read; only Hostel Admin / Chief Warden can write."""

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in SAFE_METHODS:
            return True
        return _has_role(request.user, HOSTEL_ADMIN_ROLES)


class IsAllocationManagerOrReadOnly(BasePermission):
    """Allow scoped read access and restrict Wardens strictly to their assigned hostel."""

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in SAFE_METHODS:
            return True
        return _has_role(request.user, ALLOCATION_MANAGE_ROLES)

    def has_object_permission(self, request, view, obj):
        if is_warden_only(request.user):
            return warden_can_manage_hostel(request.user, obj.room.block.hostel.code)
        if request.method in SAFE_METHODS:
            return (
                request.user.is_superuser
                or getattr(request.user, "role", None) in STAFF_READ_ROLES
                or obj.student_id == request.user.pk
            )
        return _has_role(request.user, ALLOCATION_MANAGE_ROLES)
