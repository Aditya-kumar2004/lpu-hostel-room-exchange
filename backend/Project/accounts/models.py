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
        ("DEAN", "Dean"),
    ]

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

    objects = UserManager()

    USERNAME_FIELD = "email"

    REQUIRED_FIELDS = []

    def __str__(self):
        return self.email


class PasswordResetOTP(models.Model):

    email = models.EmailField()
    otp = models.CharField(max_length=6)
    reset_token = models.CharField(max_length=64, blank=True)
    is_verified = models.BooleanField(default=False)
    is_used = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def is_expired(self):
        return timezone.now() > self.created_at + timedelta(minutes=10)

    def __str__(self):
        return f"{self.email} ({self.otp})"
