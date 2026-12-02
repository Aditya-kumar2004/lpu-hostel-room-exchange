from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.contrib.auth.forms import UserChangeForm, UserCreationForm
from django.contrib.auth.hashers import identify_hasher

from .models import PasswordResetOTP, PendingRegistrationOTP, User


class CustomUserCreationForm(UserCreationForm):
    class Meta(UserCreationForm.Meta):
        model = User
        fields = (
            "email",
            "first_name",
            "last_name",
            "reg_no",
            "phone_number",
            "role",
            "hostel",
            "room",
            "is_active",
        )


class CustomUserChangeForm(UserChangeForm):
    class Meta(UserChangeForm.Meta):
        model = User
        fields = "__all__"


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
class UserAdmin(BaseUserAdmin):
    form = CustomUserChangeForm
    add_form = CustomUserCreationForm
    model = User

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

    fieldsets = (
        (None, {"fields": ("email", "password")}),
        (
            "Personal & Hostel Info",
            {
                "fields": (
                    "first_name",
                    "last_name",
                    "reg_no",
                    "phone_number",
                    "role",
                    "hostel",
                    "room",
                    "notification_preferences",
                )
            },
        ),
        (
            "Permissions",
            {
                "fields": (
                    "is_active",
                    "is_staff",
                    "is_superuser",
                    "groups",
                    "user_permissions",
                )
            },
        ),
        ("Important dates", {"fields": ("last_login", "date_joined")}),
    )

    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": (
                    "email",
                    "first_name",
                    "last_name",
                    "reg_no",
                    "phone_number",
                    "role",
                    "hostel",
                    "room",
                    "password1",
                    "password2",
                    "is_active",
                ),
            },
        ),
    )

    def save_model(self, request, obj, form, change):
        if obj.password:
            try:
                identify_hasher(obj.password)
            except ValueError:
                obj.set_password(obj.password)
        super().save_model(request, obj, form, change)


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
