from django.contrib import admin
from .models import PasswordResetOTP, PendingRegistrationOTP, User


def _build_role_action(role_code, role_label):
    """Build a bulk Django Admin action that assigns a specific role to selected users."""

    def action(modeladmin, request, queryset):
        updated = queryset.update(role=role_code)
        modeladmin.message_user(
            request,
            f"Updated {updated} user(s) to {role_label}.",
        )

    action.__name__ = f"set_role_{role_code.lower()}"
    action.short_description = f"Change role to {role_label}"
    return action


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = (
        "email",
        "reg_no",
        "first_name",
        "last_name",
        "role",
        "hostel",
        "room",
        "is_active",
    )
    list_editable = ("role", "hostel")
    search_fields = ("email", "reg_no", "first_name", "last_name", "hostel")
    list_filter = ("role", "hostel", "is_active")
    ordering = ("email",)
    actions = [_build_role_action(code, label) for code, label in User.ROLE_CHOICES]


@admin.register(PendingRegistrationOTP)
class PendingRegistrationOTPAdmin(admin.ModelAdmin):
    list_display = ("email", "otp", "is_used", "created_at")
    search_fields = ("email",)
    list_filter = ("is_used",)


@admin.register(PasswordResetOTP)
class PasswordResetOTPAdmin(admin.ModelAdmin):
    list_display = ("email", "otp", "is_verified", "is_used", "created_at")
    search_fields = ("email",)
    list_filter = ("is_verified", "is_used")
