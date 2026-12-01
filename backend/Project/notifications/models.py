from django.conf import settings
from django.db import models


class ContactInquiry(models.Model):
    name = models.CharField(max_length=120)
    reg_no = models.CharField(max_length=30, blank=True)
    email = models.EmailField()
    subject = models.CharField(max_length=160)
    message = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name_plural = "Contact inquiries"

    def __str__(self):
        return f"{self.subject} — {self.name} ({self.email})"


class Notification(models.Model):
    class Category(models.TextChoices):
        CONTACT_INQUIRY = "CONTACT_INQUIRY", "Contact Query"
        EXCHANGE_MATCH = "EXCHANGE_MATCH", "Exchange Match"
        EXCHANGE_APPROVAL = "EXCHANGE_APPROVAL", "Exchange Approval"
        EXCHANGE_TRANSFER = "EXCHANGE_TRANSFER", "Room Transfer"
        ELIGIBILITY_ALERT = "ELIGIBILITY_ALERT", "Eligibility Alert"
        GENERAL = "GENERAL", "General"

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    inquiry = models.ForeignKey(
        ContactInquiry,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="notifications",
    )
    category = models.CharField(
        max_length=30,
        choices=Category.choices,
        default=Category.CONTACT_INQUIRY,
    )
    title = models.CharField(max_length=200)
    message = models.TextField()
    sender_name = models.CharField(max_length=120, blank=True)
    sender_reg_no = models.CharField(max_length=30, blank=True)
    sender_email = models.EmailField(blank=True)
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.recipient.email} — {self.title}"
