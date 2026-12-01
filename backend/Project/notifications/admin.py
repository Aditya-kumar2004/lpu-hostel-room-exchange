from django.contrib import admin

from .models import ContactInquiry, Notification


@admin.register(ContactInquiry)
class ContactInquiryAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "reg_no", "email", "subject", "created_at")
    search_fields = ("name", "reg_no", "email", "subject", "message")
    ordering = ("-created_at",)


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "recipient",
        "category",
        "title",
        "sender_name",
        "sender_reg_no",
        "sender_email",
        "is_read",
        "created_at",
    )
    list_filter = ("category", "is_read")
    search_fields = ("recipient__email", "title", "sender_name", "sender_reg_no", "sender_email")
    ordering = ("-created_at",)
