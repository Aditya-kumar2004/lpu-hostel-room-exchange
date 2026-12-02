import uuid

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from hostels.models import Room


def _generate_code(prefix):
    return f"{prefix}-{uuid.uuid4().hex[:10].upper()}"


class ExchangeRequest(models.Model):
    """Student-submitted request to swap or rotate out of their currently allocated room."""

    class RequestStatus(models.TextChoices):
        OPEN = "OPEN", "Open"
        MATCHED = "MATCHED", "Matched in Proposal"
        PENDING_APPROVAL = "PENDING_APPROVAL", "Pending Approval"
        APPROVED = "APPROVED", "Approved & Executed"
        REJECTED = "REJECTED", "Rejected"
        WITHDRAWN = "WITHDRAWN", "Withdrawn"
        EXPIRED = "EXPIRED", "Expired"
        CANCELLED = "CANCELLED", "Cancelled"

    ACTIVE_STATUSES = (
        RequestStatus.OPEN,
        RequestStatus.MATCHED,
        RequestStatus.PENDING_APPROVAL,
    )

    request_code = models.CharField(max_length=24, unique=True, editable=False)
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="exchange_requests",
    )
    current_allocation = models.ForeignKey(
        "hostels.RoomAllocation",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="exchange_requests",
    )
    current_room = models.ForeignKey(
        "hostels.Room",
        on_delete=models.PROTECT,
        related_name="outgoing_requests",
    )
    desired_room = models.ForeignKey(
        "hostels.Room",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="incoming_requests",
    )
    preferred_hostel = models.ForeignKey(
        "hostels.Hostel",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="preferred_requests",
    )
    preferred_block = models.ForeignKey(
        "hostels.Block",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="preferred_requests",
    )
    preferred_room_type = models.CharField(
        max_length=10,
        choices=Room.RoomType.choices,
        blank=True,
    )
    allow_cross_hostel = models.BooleanField(default=False)
    reason = models.TextField(blank=True)
    status = models.CharField(
        max_length=24,
        choices=RequestStatus.choices,
        default=RequestStatus.OPEN,
    )
    eligibility_checked_at = models.DateTimeField(null=True, blank=True)
    is_eligible_snapshot = models.BooleanField(default=True)
    eligibility_notes = models.JSONField(default=list, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["status", "expires_at"]),
            models.Index(fields=["student", "status"]),
            models.Index(fields=["current_room", "status"]),
            models.Index(fields=["desired_room", "status"]),
            models.Index(fields=["preferred_hostel", "preferred_room_type", "status"]),
        ]

    def save(self, *args, **kwargs):
        if not self.request_code:
            self.request_code = _generate_code("REQ")
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.request_code} ({self.student.email} · {self.status})"


class MatchProposal(models.Model):
    """Detected direct 2-party swap or multi-party (3-5) rotation cycle awaiting consent/approval."""

    class ProposalType(models.TextChoices):
        VACANT = "VACANT", "Direct Vacant-Bed Move"
        DIRECT = "DIRECT", "2-Party Direct Swap"
        CYCLE_3 = "CYCLE_3", "3-Party Cycle"
        CYCLE_4 = "CYCLE_4", "4-Party Cycle"
        CYCLE_5 = "CYCLE_5", "5-Party Cycle"

    class ProposalStatus(models.TextChoices):
        PENDING_ACCEPTANCE = "PENDING_ACCEPTANCE", "Pending Participant Acceptance"
        PENDING_WARDEN_APPROVAL = "PENDING_WARDEN_APPROVAL", "Pending Warden Approval"
        PENDING_CHIEF_WARDEN_APPROVAL = (
            "PENDING_CHIEF_WARDEN_APPROVAL",
            "Pending Chief Warden Approval",
        )
        APPROVED = "APPROVED", "Approved & Executed"
        REJECTED = "REJECTED", "Rejected"
        CANCELLED = "CANCELLED", "Cancelled"
        EXPIRED = "EXPIRED", "Expired"

    ACTIVE_STATUSES = (
        ProposalStatus.PENDING_ACCEPTANCE,
        ProposalStatus.PENDING_WARDEN_APPROVAL,
        ProposalStatus.PENDING_CHIEF_WARDEN_APPROVAL,
    )

    proposal_code = models.CharField(max_length=24, unique=True, editable=False)
    proposal_type = models.CharField(max_length=16, choices=ProposalType.choices)
    cycle_length = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)]
    )
    is_cross_hostel = models.BooleanField(default=False)
    cycle_signature = models.CharField(max_length=255, db_index=True)
    status = models.CharField(
        max_length=32,
        choices=ProposalStatus.choices,
        default=ProposalStatus.PENDING_ACCEPTANCE,
    )
    expires_at = models.DateTimeField(db_index=True)
    all_accepted_at = models.DateTimeField(null=True, blank=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    executed_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="triggered_proposals",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["status", "expires_at"])]
        constraints = [
            models.UniqueConstraint(
                fields=["cycle_signature"],
                condition=models.Q(
                    status__in=[
                        "PENDING_ACCEPTANCE",
                        "PENDING_WARDEN_APPROVAL",
                        "PENDING_CHIEF_WARDEN_APPROVAL",
                    ]
                ),
                name="unique_active_proposal_signature",
            )
        ]

    def save(self, *args, **kwargs):
        if not self.proposal_code:
            self.proposal_code = _generate_code("PRP")
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.proposal_code} ({self.proposal_type} · {self.status})"


class ProposalParticipant(models.Model):
    """Single participant hop inside a direct or multi-party match proposal cycle."""

    class ResponseStatus(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ACCEPTED = "ACCEPTED", "Accepted"
        DECLINED = "DECLINED", "Declined"
        EXPIRED = "EXPIRED", "Expired"

    proposal = models.ForeignKey(
        MatchProposal,
        on_delete=models.CASCADE,
        related_name="participants",
    )
    exchange_request = models.ForeignKey(
        ExchangeRequest,
        on_delete=models.PROTECT,
        related_name="proposal_participations",
    )
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="proposal_participations",
    )
    sequence_order = models.PositiveSmallIntegerField()
    from_room = models.ForeignKey(
        "hostels.Room",
        on_delete=models.PROTECT,
        related_name="cycle_departures",
    )
    to_room = models.ForeignKey(
        "hostels.Room",
        on_delete=models.PROTECT,
        related_name="cycle_arrivals",
    )
    response_status = models.CharField(
        max_length=16,
        choices=ResponseStatus.choices,
        default=ResponseStatus.PENDING,
    )
    responded_at = models.DateTimeField(null=True, blank=True)
    response_remarks = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["sequence_order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["proposal", "student"],
                name="unique_student_per_proposal",
            ),
            models.UniqueConstraint(
                fields=["proposal", "sequence_order"],
                name="unique_step_per_proposal",
            ),
        ]

    def __str__(self):
        return f"{self.proposal.proposal_code} #{self.sequence_order}: {self.student.email}"


class ApprovalRecord(models.Model):
    """Immutable decision record authored by a Warden or Chief Warden on a proposal."""

    class Decision(models.TextChoices):
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"
        ESCALATED = "ESCALATED", "Escalated"

    proposal = models.ForeignKey(
        MatchProposal,
        on_delete=models.CASCADE,
        related_name="approvals",
    )
    approver = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="exchange_approvals",
    )
    approver_role = models.CharField(max_length=20)
    hostel = models.ForeignKey(
        "hostels.Hostel",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="approval_records",
    )
    decision = models.CharField(max_length=16, choices=Decision.choices)
    remarks = models.TextField(blank=True)
    decided_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-decided_at", "-id"]

    def __str__(self):
        return f"{self.proposal.proposal_code} — {self.approver_role} {self.decision}"


class TransferRecord(models.Model):
    """Permanent completed room-transfer ledger entry created atomically upon execution."""

    transfer_code = models.CharField(max_length=32, unique=True, editable=False)
    proposal = models.ForeignKey(
        MatchProposal,
        on_delete=models.PROTECT,
        related_name="transfers",
    )
    exchange_request = models.ForeignKey(
        ExchangeRequest,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="transfers",
    )
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="transfer_records",
    )
    from_room = models.ForeignKey(
        "hostels.Room",
        on_delete=models.PROTECT,
        related_name="transfers_out",
    )
    to_room = models.ForeignKey(
        "hostels.Room",
        on_delete=models.PROTECT,
        related_name="transfers_in",
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="authorized_transfers",
    )
    approval_remarks = models.TextField(blank=True)
    transferred_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-transferred_at", "-id"]
        indexes = [
            models.Index(fields=["student", "-transferred_at"]),
            models.Index(fields=["transferred_at"]),
        ]

    def save(self, *args, **kwargs):
        if not self.transfer_code:
            self.transfer_code = _generate_code("TRF")
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.transfer_code}: {self.student.email} ({self.from_room_id} -> {self.to_room_id})"


class AuditLog(models.Model):
    """System-wide immutable audit trail for policy changes, approvals, and transfers."""

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    actor_role = models.CharField(max_length=30, blank=True)
    action = models.CharField(max_length=64, db_index=True)
    entity_type = models.CharField(max_length=64, db_index=True)
    entity_id = models.CharField(max_length=64, db_index=True)
    summary = models.CharField(max_length=255)
    details = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["entity_type", "entity_id"]),
            models.Index(fields=["action", "-created_at"]),
        ]

    def __str__(self):
        return f"[{self.action}] {self.entity_type}#{self.entity_id}: {self.summary}"
