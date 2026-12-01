from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import ContactInquiry, Notification

User = get_user_model()


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class ContactAndNotificationTests(APITestCase):

    def setUp(self):
        cache.clear()
        self.chief_warden = User.objects.create_user(
            email="chief.warden@lpu.co.in",
            password="Password@123",
            first_name="Harpreet",
            last_name="Singh",
            role="CHIEF_WARDEN",
        )
        self.hostel_admin = User.objects.create_user(
            email="admin@lpu.co.in",
            password="Password@123",
            first_name="Ankit",
            last_name="Verma",
            role="HOSTEL_ADMIN",
        )
        self.inactive_admin = User.objects.create_user(
            email="inactive.admin@lpu.co.in",
            password="Password@123",
            role="HOSTEL_ADMIN",
            is_active=False,
        )
        self.warden = User.objects.create_user(
            email="warden.bh4@lpu.co.in",
            password="Password@123",
            role="WARDEN",
            hostel="BH-4",
        )
        self.student = User.objects.create_user(
            email="rahul.12215678@lpu.in",
            password="Password@123",
            first_name="Rahul",
            last_name="Sharma",
            reg_no="12215678",
            role="STUDENT",
        )
        self.contact_url = reverse("contact-create")
        self.notif_list_url = reverse("notification-list")
        self.mark_all_url = reverse("notification-mark-all-read")

    def test_contact_inquiry_notifies_chief_and_admin_in_app_and_via_branded_emails(self):
        res = self.client.post(
            self.contact_url,
            {
                "name": "Rahul Sharma",
                "regNo": "12215678",
                "email": "rahul.12215678@lpu.in",
                "subject": "Hostel Room Exchange Query",
                "message": "Need help transferring from BH-4 B-214 to BH-5 block.",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data["staff_notified"], 2)
        self.assertEqual(ContactInquiry.objects.count(), 1)
        self.assertEqual(Notification.objects.count(), 2)

        # In-app notifications created ONLY for active Chief Warden & Hostel Admin
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.chief_warden,
                sender_name="Rahul Sharma",
                sender_reg_no="12215678",
                sender_email="rahul.12215678@lpu.in",
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.hostel_admin,
                sender_reg_no="12215678",
            ).exists()
        )
        self.assertFalse(Notification.objects.filter(recipient=self.inactive_admin).exists())
        self.assertFalse(Notification.objects.filter(recipient=self.warden).exists())
        self.assertFalse(Notification.objects.filter(recipient=self.student).exists())

        # Emails sent: 1 greeting email to sender + 1 to Chief Warden + 1 to Hostel Admin
        self.assertEqual(len(mail.outbox), 3)
        by_recipient = {msg.to[0]: msg for msg in mail.outbox}
        self.assertIn("rahul.12215678@lpu.in", by_recipient)
        self.assertIn("chief.warden@lpu.co.in", by_recipient)
        self.assertIn("admin@lpu.co.in", by_recipient)

        greeting_html = by_recipient["rahul.12215678@lpu.in"].alternatives[0][0]
        self.assertIn("We Received Your Inquiry!", greeting_html)
        self.assertIn("12215678", greeting_html)
        self.assertIn("cid:lpu_logo", greeting_html)

        staff_html = by_recipient["admin@lpu.co.in"].alternatives[0][0]
        self.assertIn("Rahul Sharma", staff_html)
        self.assertIn("12215678", staff_html)
        self.assertIn("rahul.12215678@lpu.in", staff_html)
        self.assertIn("Need help transferring from BH-4 B-214", staff_html)
        self.assertIn("cid:lpu_logo", staff_html)

    def test_notifications_api_isolation_and_read_toggles(self):
        self.client.post(
            self.contact_url,
            {
                "name": "Aman Gill",
                "regNo": "12215679",
                "email": "aman.12215679@lpu.in",
                "subject": "Eligibility or Policy Issue",
                "message": "Checking eligibility cooling-off period for BH-2 swap.",
            },
            format="json",
        )

        # Student sees 0 contact inquiry alerts
        self.client.force_authenticate(user=self.student)
        student_notifs = self.client.get(self.notif_list_url)
        self.assertEqual(student_notifs.status_code, status.HTTP_200_OK)
        self.assertEqual(len(student_notifs.data), 0)

        # Chief Warden sees notification with sender metadata
        self.client.force_authenticate(user=self.chief_warden)
        cw_res = self.client.get(self.notif_list_url)
        self.assertEqual(cw_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(cw_res.data), 1)
        notif_id = cw_res.data[0]["id"]
        self.assertEqual(cw_res.data[0]["sender_name"], "Aman Gill")
        self.assertEqual(cw_res.data[0]["sender_reg_no"], "12215679")
        self.assertEqual(cw_res.data[0]["sender_email"], "aman.12215679@lpu.in")
        self.assertFalse(cw_res.data[0]["is_read"])

        # Another user (Admin) cannot mark Chief Warden's notification read
        self.client.force_authenticate(user=self.hostel_admin)
        cross_read = self.client.patch(
            reverse("notification-mark-read", kwargs={"pk": notif_id})
        )
        self.assertEqual(cross_read.status_code, status.HTTP_404_NOT_FOUND)

        # Admin marks all own notifications read cleanly
        mark_all = self.client.post(self.mark_all_url)
        self.assertEqual(mark_all.status_code, status.HTTP_200_OK)
        self.assertEqual(mark_all.data["updated"], 1)

        # Chief Warden marks their notification read cleanly
        self.client.force_authenticate(user=self.chief_warden)
        read_res = self.client.patch(reverse("notification-mark-read", kwargs={"pk": notif_id}))
        self.assertEqual(read_res.status_code, status.HTTP_200_OK)
        self.assertTrue(read_res.data["is_read"])
