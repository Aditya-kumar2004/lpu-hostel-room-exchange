from django.contrib import admin

from .models import PolicyConfig, StudentStanding


@admin.register(PolicyConfig)
class PolicyConfigAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "is_active",
        "max_chain_length",
        "cooling_off_days",
        "proposal_validity_hours",
        "require_fee_clearance",
        "require_no_disciplinary_hold",
        "allow_cross_hostel_exchanges",
        "updated_at",
    )
    list_filter = ("is_active", "require_fee_clearance", "require_no_disciplinary_hold")


@admin.register(StudentStanding)
class StudentStandingAdmin(admin.ModelAdmin):
    list_display = (
        "student",
        "fee_cleared",
        "outstanding_fee_amount",
        "has_disciplinary_hold",
        "manual_block",
        "last_transfer_at",
        "updated_at",
    )
    list_filter = ("fee_cleared", "has_disciplinary_hold", "manual_block")
    search_fields = ("student__email", "student__reg_no")
