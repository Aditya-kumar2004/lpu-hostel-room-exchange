from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import IntegrityError, models, transaction


class PolicyConfig(models.Model):
    """Global governance rules controlling hostel room-exchange eligibility and matching."""

    name = models.CharField(max_length=80, default="Campus Default Exchange Policy")
    is_active = models.BooleanField(default=True)
    max_chain_length = models.PositiveSmallIntegerField(
        default=5,
        validators=[MinValueValidator(3), MaxValueValidator(5)],
        help_text="Maximum number of participants permitted in a rotation cycle (3-5).",
    )
    allow_direct_swaps = models.BooleanField(default=True)
    cooling_off_days = models.PositiveIntegerField(
        default=30,
        validators=[MaxValueValidator(365)],
        help_text="Minimum days required between completed transfers before requesting another swap.",
    )
    proposal_validity_hours = models.PositiveIntegerField(
        default=48,
        validators=[MinValueValidator(1), MaxValueValidator(720)],
        help_text="Hours before an unaccepted match proposal automatically expires.",
    )
    request_validity_days = models.PositiveIntegerField(
        default=30,
        validators=[MinValueValidator(1), MaxValueValidator(180)],
        help_text="Days before an unmatched open exchange request expires.",
    )
    max_active_requests_per_student = models.PositiveSmallIntegerField(
        default=1,
        validators=[MinValueValidator(1), MaxValueValidator(5)],
    )
    require_fee_clearance = models.BooleanField(default=True)
    require_no_disciplinary_hold = models.BooleanField(default=True)
    allow_cross_hostel_exchanges = models.BooleanField(default=True)
    enforce_gender_policy = models.BooleanField(default=True)
    enforce_same_room_type = models.BooleanField(default=False)
    auto_expire_stale_requests = models.BooleanField(default=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_policies",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "-id"]
        verbose_name = "Exchange policy configuration"
        verbose_name_plural = "Exchange policy configurations"

    def __str__(self):
        return f"{self.name} (max chain {self.max_chain_length}, cool-off {self.cooling_off_days}d)"

    @classmethod
    def get_active(cls):
        """Return the active campus policy, creating default settings once if empty."""
        active = cls.objects.filter(is_active=True).order_by("-updated_at", "-id").first()
        if active is not None:
            return active
        try:
            with transaction.atomic():
                active = cls.objects.filter(is_active=True).order_by("-updated_at", "-id").first()
                if active is None:
                    active = cls.objects.create(is_active=True)
                return active
        except IntegrityError:  # pragma: no cover - concurrent first creation
            return cls.objects.filter(is_active=True).order_by("-updated_at", "-id").first()


class StudentStanding(models.Model):
    """Stores fee clearance, disciplinary holds, and manual blocks evaluated during eligibility."""

    student = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="eligibility_standing",
    )
    fee_cleared = models.BooleanField(default=True)
    outstanding_fee_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    has_disciplinary_hold = models.BooleanField(default=False)
    disciplinary_remarks = models.TextField(blank=True)
    last_transfer_at = models.DateTimeField(null=True, blank=True)
    manual_block = models.BooleanField(default=False)
    manual_block_reason = models.CharField(max_length=255, blank=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_student_standings",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "student__email"]

    def __str__(self):
        return f"{self.student.email} (fee_cleared={self.fee_cleared}, disc_hold={self.has_disciplinary_hold})"

    @classmethod
    def for_student(cls, student):
        """Return persisted standing or an in-memory default clearance object for read checks."""
        if student is None or not getattr(student, "pk", None):
            return None
        standing = cls.objects.filter(student=student).first()
        if standing is not None:
            return standing
        return cls(student=student)
