import logging

from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .emails import send_contact_greeting_email, send_staff_contact_alert_email
from .models import Notification
from .serializers import ContactInquiryCreateSerializer, NotificationSerializer

logger = logging.getLogger(__name__)
User = get_user_model()
CONTACT_RECIPIENT_ROLES = ("CHIEF_WARDEN", "HOSTEL_ADMIN")


class ContactInquiryCreateView(APIView):
    """Persist Contact Us message, notify Chief Warden & Admin in-app, and send branded emails."""

    permission_classes = [AllowAny]
    throttle_scope = "contact"

    def post(self, request):
        serializer = ContactInquiryCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            inquiry = serializer.save()
            recipients = list(
                User.objects.filter(role__in=CONTACT_RECIPIENT_ROLES, is_active=True).order_by(
                    "id"
                )
            )
            notifications = [
                Notification(
                    recipient=staff_user,
                    inquiry=inquiry,
                    category=Notification.Category.CONTACT_INQUIRY,
                    title=inquiry.subject,
                    message=inquiry.message,
                    sender_name=inquiry.name,
                    sender_reg_no=inquiry.reg_no,
                    sender_email=inquiry.email,
                )
                for staff_user in recipients
            ]
            if notifications:
                Notification.objects.bulk_create(notifications)

        try:
            send_contact_greeting_email(inquiry)
        except Exception as exc:  # pragma: no cover - SMTP relay resilience
            logger.warning("Failed sending contact greeting email to %s: %s", inquiry.email, exc)

        seen_emails = set()
        for staff_user in recipients:
            addr = (staff_user.email or "").strip().lower()
            if not addr or addr in seen_emails:
                continue
            seen_emails.add(addr)
            try:
                send_staff_contact_alert_email(staff_user, inquiry)
            except Exception as exc:  # pragma: no cover - SMTP relay resilience
                logger.warning("Failed sending staff alert email to %s: %s", addr, exc)

        return Response(
            {
                "detail": "Message sent! Our Chief Warden & Hostel Admin team has been notified, and a confirmation email has been sent to you.",
                "inquiry_id": inquiry.id,
                "staff_notified": len(recipients),
            },
            status=status.HTTP_201_CREATED,
        )


class NotificationListView(generics.ListAPIView):
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = Notification.objects.select_related("inquiry").filter(
            recipient=self.request.user
        )
        unread_only = (self.request.query_params.get("unread") or "").strip().lower()
        if unread_only in ("true", "1", "yes"):
            queryset = queryset.filter(is_read=False)
        return queryset


class NotificationMarkReadView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):
        notif = (
            Notification.objects.select_related("inquiry")
            .filter(pk=pk, recipient=request.user)
            .first()
        )
        if notif is None:
            return Response({"detail": "Notification not found."}, status=status.HTTP_404_NOT_FOUND)

        if not notif.is_read:
            notif.is_read = True
            notif.save(update_fields=["is_read"])

        return Response(NotificationSerializer(notif).data, status=status.HTTP_200_OK)


class NotificationMarkAllReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        updated = Notification.objects.filter(recipient=request.user, is_read=False).update(
            is_read=True
        )
        return Response({"updated": updated}, status=status.HTTP_200_OK)
