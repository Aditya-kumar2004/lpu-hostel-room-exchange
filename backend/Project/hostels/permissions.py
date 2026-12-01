from rest_framework.permissions import BasePermission, SAFE_METHODS


STAFF_READ_ROLES = {"WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN", "DEAN"}
HOSTEL_ADMIN_ROLES = {"HOSTEL_ADMIN", "CHIEF_WARDEN"}
ALLOCATION_MANAGE_ROLES = {"WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN"}


def _has_role(user, allowed_roles):
    return bool(
        user
        and user.is_authenticated
        and (user.is_superuser or getattr(user, "role", None) in allowed_roles)
    )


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
    """Allow authenticated users to view allowed allocations; only staff can create/update."""

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in SAFE_METHODS:
            return True
        return _has_role(request.user, ALLOCATION_MANAGE_ROLES)
