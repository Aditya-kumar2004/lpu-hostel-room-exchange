from datetime import timedelta
from django.db import models
from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.utils import timezone


class UserManager(BaseUserManager):

    def create_user(self, email, password=None, **extra_fields):

        if not email:
            raise ValueError("Email is required")

        email = self.normalize_email(email)

        user = self.model(
            email=email,
            **extra_fields
        )

        user.set_password(password)
        user.save(using=self._db)

        return user

    def create_superuser(self, email, password=None, **extra_fields):

        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        extra_fields.setdefault("role", "HOSTEL_ADMIN")

        return self.create_user(
            email,
            password,
            **extra_fields
        )


class User(AbstractUser):

    ROLE_CHOICES = [
        ("STUDENT", "Student"),
        ("WARDEN", "Warden"),
        ("CHIEF_WARDEN", "Chief Warden"),
        ("HOSTEL_ADMIN", "Hostel Administrator"),
    ]

    DEFAULT_NOTIFICATION_PREFERENCES = {
        "email_match_found": True,
        "email_proposal_updates": True,
        "email_approval_decisions": True,
        "email_expiry_reminders": True,
        "in_app_alerts": True,
        "weekly_summary_digest": False,
    }

    username = None

    email = models.EmailField(unique=True)

    reg_no = models.CharField(
        max_length=30,
        unique=True,
        null=True,
        blank=True
    )

    role = models.CharField(
        max_length=30,
        choices=ROLE_CHOICES,
        default="STUDENT"
    )

    phone_number = models.CharField(
        max_length=15,
        blank=True
    )

    hostel = models.CharField(
        max_length=50,
        blank=True
    )

    room = models.CharField(
        max_length=20,
        blank=True
    )

    notification_preferences = models.JSONField(
        default=dict,
        blank=True
    )

    objects = UserManager()

    USERNAME_FIELD = "email"

    REQUIRED_FIELDS = []

    def get_notification_preferences(self):
        merged = dict(self.DEFAULT_NOTIFICATION_PREFERENCES)
        stored = self.notification_preferences if isinstance(self.notification_preferences, dict) else {}
        for key in merged:
            if key in stored and isinstance(stored[key], bool):
                merged[key] = stored[key]
        return merged

    def __str__(self):
        return self.email


class BaseOTPCode(models.Model):

    MAX_ATTEMPTS = 5
    OTP_TTL_MINUTES = 10

    email = models.EmailField()
    otp = models.CharField(max_length=6)
    failed_attempts = models.PositiveSmallIntegerField(default=0)
    is_used = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        abstract = True

    def is_expired(self):
        return timezone.now() > self.created_at + timedelta(minutes=self.OTP_TTL_MINUTES)

    def is_locked(self):
        return self.failed_attempts >= self.MAX_ATTEMPTS


class PendingRegistrationOTP(BaseOTPCode):

    payload = models.JSONField()

    def __str__(self):
        return f"{self.email} ({self.otp})"


class PasswordResetOTP(BaseOTPCode):

    reset_token = models.CharField(max_length=64, blank=True)
    is_verified = models.BooleanField(default=False)

    def __str__(self):
        return f"{self.email} ({self.otp})"
