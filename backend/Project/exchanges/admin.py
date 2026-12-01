from django.contrib import admin

from .models import (
    ApprovalRecord,
    AuditLog,
    ExchangeRequest,
    MatchProposal,
    ProposalParticipant,
    TransferRecord,
)


@admin.register(ExchangeRequest)
class ExchangeRequestAdmin(admin.ModelAdmin):
    list_display = (
        "request_code",
        "student",
        "current_room",
        "desired_room",
        "preferred_hostel",
        "status",
        "expires_at",
        "created_at",
    )
    list_filter = ("status", "allow_cross_hostel")
    search_fields = ("request_code", "student__email", "student__reg_no")


@admin.register(MatchProposal)
class MatchProposalAdmin(admin.ModelAdmin):
    list_display = (
        "proposal_code",
        "proposal_type",
        "cycle_length",
        "is_cross_hostel",
        "status",
        "expires_at",
        "created_at",
    )
    list_filter = ("proposal_type", "status", "is_cross_hostel")
    search_fields = ("proposal_code", "cycle_signature")


@admin.register(ProposalParticipant)
class ProposalParticipantAdmin(admin.ModelAdmin):
    list_display = (
        "proposal",
        "sequence_order",
        "student",
        "from_room",
        "to_room",
        "response_status",
        "responded_at",
    )
    list_filter = ("response_status",)


@admin.register(ApprovalRecord)
class ApprovalRecordAdmin(admin.ModelAdmin):
    list_display = ("proposal", "approver", "approver_role", "hostel", "decision", "decided_at")
    list_filter = ("decision", "approver_role")


@admin.register(TransferRecord)
class TransferRecordAdmin(admin.ModelAdmin):
    list_display = (
        "transfer_code",
        "student",
        "from_room",
        "to_room",
        "approved_by",
        "transferred_at",
    )
    search_fields = ("transfer_code", "student__email", "student__reg_no")


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("action", "entity_type", "entity_id", "actor", "actor_role", "created_at")
    list_filter = ("action", "entity_type")
    search_fields = ("summary", "entity_id", "actor__email")
