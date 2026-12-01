from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import PasswordResetOTP


User = get_user_model()


class AccountsAuthTests(APITestCase):

    def setUp(self):
        self.register_url = reverse("register")
        self.login_url = reverse("login")
        self.logout_url = reverse("logout")
        self.profile_url = reverse("profile")
        self.reset_request_url = reverse("password_reset")
        self.reset_verify_url = reverse("password_reset_verify_otp")
        self.reset_confirm_url = reverse("password_reset_confirm")

    def test_register_and_login_with_email_or_reg_no(self):
        res = self.client.post(
            self.register_url,
            {
                "fullName": "Rahul Sharma",
                "regNo": "12215678",
                "email": "rahul.12215678@lpu.in",
                "mobile": "9876543210",
                "hostel": "BH-4",
                "room": "b-214",
                "password": "StrongPass@123",
                "confirmPassword": "StrongPass@123",
                "role": "STUDENT",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertIn("access", res.data)
        self.assertIn("refresh", res.data)
        self.assertEqual(res.data["user"]["name"], "Rahul Sharma")
        self.assertEqual(res.data["user"]["regNo"], "12215678")
        self.assertEqual(res.data["user"]["hostel"], "BH-4")
        self.assertEqual(res.data["user"]["room"], "B-214")
        self.assertEqual(res.data["user"]["role"], "STUDENT")

        # Login with registration number + matching role
        login_res = self.client.post(
            self.login_url,
            {
                "identifier": "12215678",
                "password": "StrongPass@123",
                "role": "STUDENT",
            },
            format="json",
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        self.assertEqual(login_res.data["user"]["email"], "rahul.12215678@lpu.in")

        # Login with mismatched role is rejected
        wrong_role = self.client.post(
            self.login_url,
            {
                "identifier": "rahul.12215678@lpu.in",
                "password": "StrongPass@123",
                "role": "WARDEN",
            },
            format="json",
        )
        self.assertEqual(wrong_role.status_code, status.HTTP_401_UNAUTHORIZED)

        # Fetch profile with Bearer token
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_res.data['access']}")
        profile_res = self.client.get(self.profile_url)
        self.assertEqual(profile_res.status_code, status.HTTP_200_OK)
        self.assertEqual(profile_res.data["name"], "Rahul Sharma")

        # Logout blacklists refresh token
        logout_res = self.client.post(
            self.logout_url,
            {"refresh": login_res.data["refresh"]},
            format="json",
        )
        self.assertEqual(logout_res.status_code, status.HTTP_200_OK)

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_forgot_password_otp_flow(self):
        User.objects.create_user(
            email="warden.bh4@lpu.co.in",
            password="OldPassword@123",
            first_name="Dr. Meenakshi",
            last_name="Rao",
            reg_no="W1042",
            role="WARDEN",
            hostel="BH-4",
        )

        req_res = self.client.post(
            self.reset_request_url,
            {"email": "warden.bh4@lpu.co.in"},
            format="json",
        )
        self.assertEqual(req_res.status_code, status.HTTP_200_OK)

        otp_record = PasswordResetOTP.objects.get(email="warden.bh4@lpu.co.in")
        verify_res = self.client.post(
            self.reset_verify_url,
            {"email": "warden.bh4@lpu.co.in", "otp": otp_record.otp},
            format="json",
        )
        self.assertEqual(verify_res.status_code, status.HTTP_200_OK)
        self.assertTrue(verify_res.data["verified"])

        confirm_res = self.client.post(
            self.reset_confirm_url,
            {
                "email": "warden.bh4@lpu.co.in",
                "otp": otp_record.otp,
                "resetToken": verify_res.data["resetToken"],
                "newPassword": "NewPassword@456",
            },
            format="json",
        )
        self.assertEqual(confirm_res.status_code, status.HTTP_200_OK)

        login_res = self.client.post(
            self.login_url,
            {
                "identifier": "W1042",
                "password": "NewPassword@456",
                "role": "WARDEN",
            },
            format="json",
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
