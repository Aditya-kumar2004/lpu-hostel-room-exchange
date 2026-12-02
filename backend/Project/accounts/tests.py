from pathlib import Path

from django.conf import settings
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .admin import UserAdmin
from .models import PasswordResetOTP, PendingRegistrationOTP
from exchanges.models import AuditLog
from hostels.models import Block, Hostel, Room, RoomAllocation


User = get_user_model()


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class AccountsAuthTests(APITestCase):

    def setUp(self):
        cache.clear()
        self.register_url = reverse("register")
        self.register_verify_url = reverse("register_verify_otp")
        self.register_resend_url = reverse("register_resend_otp")
        self.login_url = reverse("login")
        self.logout_url = reverse("logout")
        self.profile_url = reverse("profile")
        self.reset_request_url = reverse("password_reset")
        self.reset_verify_url = reverse("password_reset_verify_otp")
        self.reset_confirm_url = reverse("password_reset_confirm")

    def test_register_otp_welcome_email_and_login(self):
        # Step 1: Submit registration details -> sends OTP email with inline logo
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
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.data["requiresOtp"])
        self.assertFalse(User.objects.filter(email="rahul.12215678@lpu.in").exists())
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("Verify Your Email", mail.outbox[0].subject)
        self.assertIn("cid:lpu_logo", mail.outbox[0].alternatives[0][0])
        self.assertIn("Content-ID: <lpu_logo>", mail.outbox[0].message().as_string())

        # Resend OTP issues fresh code
        resend_res = self.client.post(
            self.register_resend_url,
            {"email": "rahul.12215678@lpu.in"},
            format="json",
        )
        self.assertEqual(resend_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 2)

        # Step 2: Verify OTP -> creates user, sends welcome email with logo, returns JWT
        pending = PendingRegistrationOTP.objects.filter(
            email="rahul.12215678@lpu.in",
            is_used=False,
        ).latest("created_at")
        verify_res = self.client.post(
            self.register_verify_url,
            {"email": "rahul.12215678@lpu.in", "otp": pending.otp},
            format="json",
        )
        self.assertEqual(verify_res.status_code, status.HTTP_201_CREATED)
        self.assertIn("access", verify_res.data)
        self.assertIn("refresh", verify_res.data)
        self.assertEqual(verify_res.data["user"]["name"], "Rahul Sharma")
        self.assertEqual(verify_res.data["user"]["regNo"], "12215678")
        self.assertEqual(verify_res.data["user"]["hostel"], "BH-4")
        self.assertEqual(verify_res.data["user"]["room"], "B-214")
        self.assertEqual(verify_res.data["user"]["role"], "STUDENT")

        self.assertEqual(len(mail.outbox), 3)
        self.assertIn("Welcome", mail.outbox[2].subject)
        self.assertIn("Rahul Sharma", mail.outbox[2].alternatives[0][0])
        self.assertIn("cid:lpu_logo", mail.outbox[2].alternatives[0][0])
        self.assertIn("Content-ID: <lpu_logo>", mail.outbox[2].message().as_string())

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

        # Fetch and update profile with Bearer token
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_res.data['access']}")
        profile_res = self.client.get(self.profile_url)
        self.assertEqual(profile_res.status_code, status.HTTP_200_OK)
        self.assertEqual(profile_res.data["name"], "Rahul Sharma")
        self.assertIsNotNone(profile_res.data["last_login"])

        patch_res = self.client.patch(
            self.profile_url,
            {"fullName": "Rahul K. Sharma", "mobile": "9988776655"},
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data["name"], "Rahul K. Sharma")
        self.assertEqual(patch_res.data["phone_number"], "9988776655")

        # Change password
        pw_res = self.client.post(
            reverse("change_password"),
            {
                "current_password": "StrongPass@123",
                "new_password": "UpdatedPass@456",
                "confirm_password": "UpdatedPass@456",
            },
            format="json",
        )
        self.assertEqual(pw_res.status_code, status.HTTP_200_OK)

        # Refresh JWT access token (rotates refresh token & blacklists previous one)
        refresh_res = self.client.post(
            reverse("token_refresh"),
            {"refresh": login_res.data["refresh"]},
            format="json",
        )
        self.assertEqual(refresh_res.status_code, status.HTTP_200_OK)
        self.assertIn("access", refresh_res.data)
        self.assertIn("refresh", refresh_res.data)

        # Logout blacklists the active rotated refresh token
        logout_res = self.client.post(
            self.logout_url,
            {"refresh": refresh_res.data["refresh"]},
            format="json",
        )
        self.assertEqual(logout_res.status_code, status.HTTP_200_OK)

    def test_forgot_password_otp_flow_with_branded_email(self):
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
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("cid:lpu_logo", mail.outbox[0].alternatives[0][0])
        self.assertIn("Content-ID: <lpu_logo>", mail.outbox[0].message().as_string())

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
            },
            format="json",
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        self.assertEqual(login_res.data["user"]["role"], "WARDEN")

    def test_public_registration_always_assigns_student_role(self):
        reg_res = self.client.post(
            self.register_url,
            {
                "fullName": "Escalation Attempt",
                "regNo": "12299999",
                "email": "attacker@lpu.in",
                "mobile": "9876500000",
                "hostel": "BH-1",
                "room": "A-101",
                "password": "StrongPass@123",
                "confirmPassword": "StrongPass@123",
                "role": "HOSTEL_ADMIN",
            },
            format="json",
        )
        self.assertEqual(reg_res.status_code, status.HTTP_200_OK)
        pending = PendingRegistrationOTP.objects.get(email="attacker@lpu.in", is_used=False)
        self.assertEqual(pending.payload["role"], "STUDENT")

        verify_res = self.client.post(
            self.register_verify_url,
            {"email": "attacker@lpu.in", "otp": pending.otp},
            format="json",
        )
        self.assertEqual(verify_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(verify_res.data["user"]["role"], "STUDENT")

    def test_profile_notification_preferences_persist_and_gate_emails(self):
        from types import SimpleNamespace
        from exchanges.emails import send_proposal_created_email

        student = User.objects.create_user(
            email="prefs.student@lpu.in",
            password="StrongPass@123",
            first_name="Prefs",
            last_name="Student",
            reg_no="12345001",
            role="STUDENT",
        )
        self.client.force_authenticate(user=student)

        get_res = self.client.get(self.profile_url)
        self.assertEqual(get_res.status_code, status.HTTP_200_OK)
        self.assertTrue(get_res.data["notification_preferences"]["email_match_found"])

        patch_res = self.client.patch(
            self.profile_url,
            {
                "fullName": "Updated Name",
                "notification_preferences": {
                    "email_match_found": False,
                    "weekly_summary_digest": True,
                },
            },
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data["name"], "Updated Name")
        self.assertFalse(patch_res.data["notification_preferences"]["email_match_found"])
        self.assertTrue(patch_res.data["notification_preferences"]["weekly_summary_digest"])

        student.refresh_from_db()
        self.assertFalse(student.get_notification_preferences()["email_match_found"])

        # Cannot alter an already verified reg_no, but blank reg_no can be completed once
        cant_change = self.client.patch(
            self.profile_url,
            {"regNo": "99999999"},
            format="json",
        )
        self.assertEqual(cant_change.status_code, status.HTTP_400_BAD_REQUEST)

        blank_reg = User.objects.create_user(email="noreg@lpu.in", password="StrongPass@123", role="STUDENT")
        self.client.force_authenticate(user=blank_reg)
        fill_res = self.client.patch(self.profile_url, {"regNo": "12408888"}, format="json")
        self.assertEqual(fill_res.status_code, status.HTTP_200_OK)
        self.assertEqual(fill_res.data["regNo"], "12408888")

        self.client.force_authenticate(user=student)

        # Unknown keys must be rejected cleanly
        bad_res = self.client.patch(
            self.profile_url,
            {"notification_preferences": {"unknown_toggle": True}},
            format="json",
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Opted-out user does not receive optional match notification emails
        mail.outbox.clear()
        fake_room = SimpleNamespace(
            room_number="B-101",
            block=SimpleNamespace(name="Block B", hostel=SimpleNamespace(code="BH-5")),
        )
        fake_proposal = SimpleNamespace(
            proposal_code="PRP-TEST01",
            expires_at=None,
            get_proposal_type_display=lambda: "2-Party Direct Swap",
        )
        fake_participant = SimpleNamespace(from_room=fake_room, to_room=fake_room)
        send_proposal_created_email(student, fake_proposal, fake_participant)
        self.assertEqual(len(mail.outbox), 0)


class UserAdminRoleTests(APITestCase):

    def setUp(self):
        self.superuser = User.objects.create_superuser(
            email="superadmin@lpu.co.in",
            password="AdminPass@123",
        )
        self.student = User.objects.create_user(
            email="student.role@lpu.in",
            password="StudentPass@123",
            reg_no="12318504",
            hostel="BH-5",
            role="STUDENT",
        )

    def test_user_admin_exposes_inline_edit_and_role_actions(self):
        registered = admin.site._registry[User]
        self.assertIsInstance(registered, UserAdmin)
        self.assertEqual(registered.list_editable, ("role", "hostel"))
        action_names = [fn.__name__ for fn in registered.actions]
        for role_code, _label in User.ROLE_CHOICES:
            self.assertIn(f"set_role_{role_code.lower()}", action_names)

    def test_superuser_can_bulk_change_user_role_from_admin_changelist(self):
        self.client.force_login(self.superuser)
        changelist_url = reverse("admin:accounts_user_changelist")

        res = self.client.post(
            changelist_url,
            {
                "action": "set_role_warden",
                "index": 0,
                "_selected_action": [str(self.student.pk)],
            },
        )
        self.assertEqual(res.status_code, status.HTTP_302_FOUND)
        self.student.refresh_from_db()
        self.assertEqual(self.student.role, "WARDEN")

    def test_django_admin_created_user_hashes_password_and_can_login(self):
        self.client.force_login(self.superuser)
        add_url = reverse("admin:accounts_user_add")
        self.assertEqual(self.client.get(add_url).status_code, status.HTTP_200_OK)

        add_res = self.client.post(
            add_url,
            {
                "email": "manual.admin@lpu.in",
                "first_name": "Sanjeet",
                "last_name": "Kumar",
                "reg_no": "12400999",
                "phone_number": "9876543210",
                "role": "STUDENT",
                "hostel": "BH-5",
                "room": "B-301",
                "password1": "StrongPortal#902",
                "password2": "StrongPortal#902",
                "is_active": "on",
            },
        )
        self.assertEqual(add_res.status_code, status.HTTP_302_FOUND)

        created = User.objects.get(email="manual.admin@lpu.in")
        self.assertTrue(created.password.startswith("pbkdf2_"))
        self.assertTrue(created.check_password("StrongPortal#902"))

        change_url = reverse("admin:accounts_user_change", args=[created.pk])
        self.assertEqual(self.client.get(change_url).status_code, status.HTTP_200_OK)

        # Log in through /api/auth/login/ right after Django Admin creation
        self.client.logout()
        login_res = self.client.post(
            reverse("login"),
            {"identifier": "manual.admin@lpu.in", "password": "StrongPortal#902"},
            format="json",
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        self.assertIn("access", login_res.data)


class AdminUserApiTests(APITestCase):

    def setUp(self):
        self.hostel_admin = User.objects.create_user(
            email="hostel.admin@lpu.co.in",
            password="AdminPass@123",
            role="HOSTEL_ADMIN",
        )
        self.chief_warden = User.objects.create_user(
            email="chief.warden@lpu.co.in",
            password="ChiefPass@123",
            role="CHIEF_WARDEN",
        )
        self.warden = User.objects.create_user(
            email="warden.bh4@lpu.co.in",
            password="WardenPass@123",
            role="WARDEN",
            hostel="BH-4",
        )
        self.student = User.objects.create_user(
            email="student.api@lpu.in",
            password="StudentPass@123",
            role="STUDENT",
            hostel="BH-5",
            room="B-602",
        )
        self.list_url = reverse("admin_user_list")
        self.role_url = reverse("admin_user_role_update", kwargs={"pk": self.student.pk})

    def test_permissions_enforce_role_boundaries(self):
        self.client.force_authenticate(user=self.student)
        self.assertEqual(self.client.get(self.list_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.patch(self.role_url, {"role": "WARDEN"}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.warden)
        self.assertEqual(self.client.get(self.list_url).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.chief_warden)
        cw_list = self.client.get(f"{self.list_url}?role=WARDEN")
        self.assertEqual(cw_list.status_code, status.HTTP_200_OK)
        self.assertEqual(len(cw_list.data), 1)
        self.assertEqual(cw_list.data[0]["email"], "warden.bh4@lpu.co.in")
        self.assertEqual(
            self.client.patch(self.role_url, {"role": "WARDEN"}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_hostel_admin_can_update_other_user_role_but_not_self(self):
        self.client.force_authenticate(user=self.hostel_admin)

        res = self.client.patch(
            self.role_url,
            {"role": "WARDEN", "hostel": "bh-5"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["role"], "WARDEN")
        self.assertEqual(res.data["hostel"], "BH-5")
        self.assertTrue(AuditLog.objects.filter(action="USER_UPDATED").exists())

        self_url = reverse("admin_user_role_update", kwargs={"pk": self.hostel_admin.pk})
        self_res = self.client.patch(self_url, {"role": "STUDENT"}, format="json")
        self.assertEqual(self_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_hostel_admin_can_create_all_four_roles_and_toggle_active(self):
        bh5 = Hostel.objects.create(name="Boys Hostel 5", code="BH-5", gender_policy="BOYS")
        b5 = Block.objects.create(hostel=bh5, name="Block B", code="B")
        room_b603 = Room.objects.create(
            block=b5, room_number="B-603", floor=6, capacity=2, room_type=Room.RoomType.DOUBLE
        )

        # Non-admins cannot create accounts via /api/auth/users/
        for actor in (self.student, self.warden, self.chief_warden):
            self.client.force_authenticate(user=actor)
            res = self.client.post(
                self.list_url,
                {
                    "email": f"blocked.{actor.role.lower()}@lpu.in",
                    "fullName": "Blocked User",
                    "role": "STUDENT",
                    "password": "StrongPass@123",
                },
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.hostel_admin)

        # WARDEN without hostel must fail validation
        bad_warden = self.client.post(
            self.list_url,
            {
                "email": "nohostel.warden@lpu.co.in",
                "fullName": "No Hostel Warden",
                "role": "WARDEN",
                "password": "StrongPass@123",
            },
            format="json",
        )
        self.assertEqual(bad_warden.status_code, status.HTTP_400_BAD_REQUEST)

        # Create STUDENT -> auto-links vacant RoomAllocation
        student_res = self.client.post(
            self.list_url,
            {
                "email": "new.student@lpu.in",
                "fullName": "Aarav Verma",
                "regNo": "12319901",
                "mobile": "9876543219",
                "role": "STUDENT",
                "hostel": "BH-5",
                "room": "B-603",
                "password": "StrongPass@123",
            },
            format="json",
        )
        self.assertEqual(student_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(student_res.data["role"], "STUDENT")
        created_student = User.objects.get(email="new.student@lpu.in")
        self.assertTrue(
            RoomAllocation.objects.filter(
                student=created_student,
                room=room_b603,
                status=RoomAllocation.AllocationStatus.ACTIVE,
            ).exists()
        )

        # Create WARDEN, CHIEF_WARDEN, and HOSTEL_ADMIN
        for role, email, hostel in (
            ("WARDEN", "new.warden@lpu.co.in", "BH-5"),
            ("CHIEF_WARDEN", "new.chief@lpu.co.in", ""),
            ("HOSTEL_ADMIN", "new.admin@lpu.co.in", ""),
        ):
            r = self.client.post(
                self.list_url,
                {
                    "email": email,
                    "fullName": f"Test {role.title()}",
                    "role": role,
                    "hostel": hostel,
                    "password": "StrongPass@123",
                },
                format="json",
            )
            self.assertEqual(r.status_code, status.HTTP_201_CREATED)
            self.assertEqual(r.data["role"], role)

        self.assertGreaterEqual(AuditLog.objects.filter(action="USER_CREATED").count(), 4)

        # Deactivate created student via PATCH
        toggle_url = reverse("admin_user_role_update", kwargs={"pk": created_student.pk})
        deactivate_res = self.client.patch(toggle_url, {"is_active": False}, format="json")
        self.assertEqual(deactivate_res.status_code, status.HTTP_200_OK)
        self.assertFalse(deactivate_res.data["is_active"])
        created_student.refresh_from_db()
        self.assertFalse(created_student.is_active)


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class SecurityAndPhase1AuthTests(APITestCase):

    def setUp(self):
        cache.clear()
        self.register_url = reverse("register")
        self.register_verify_url = reverse("register_verify_otp")
        self.login_url = reverse("login")
        self.reset_request_url = reverse("password_reset")
        self.reset_verify_url = reverse("password_reset_verify_otp")

    def test_otp_failed_attempt_lockout_on_registration_and_password_reset(self):
        # 1. Registration OTP lockout after 5 wrong tries
        reg_res = self.client.post(
            self.register_url,
            {
                "fullName": "Lockout Student",
                "regNo": "12288888",
                "email": "lockout@lpu.in",
                "mobile": "9876511111",
                "hostel": "BH-4",
                "room": "B-214",
                "password": "StrongPass@123",
                "confirmPassword": "StrongPass@123",
            },
            format="json",
        )
        self.assertEqual(reg_res.status_code, status.HTTP_200_OK)
        pending = PendingRegistrationOTP.objects.get(email="lockout@lpu.in", is_used=False)
        wrong_otp = "000000" if pending.otp != "000000" else "999999"

        for attempt in range(1, 5):
            r = self.client.post(
                self.register_verify_url,
                {"email": "lockout@lpu.in", "otp": wrong_otp},
                format="json",
            )
            self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn(f"{5 - attempt} attempt(s) remaining", r.data["otp"][0])

        # 5th failed attempt locks and invalidates the OTP
        locked = self.client.post(
            self.register_verify_url,
            {"email": "lockout@lpu.in", "otp": wrong_otp},
            format="json",
        )
        self.assertEqual(locked.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        pending.refresh_from_db()
        self.assertTrue(pending.is_used)
        self.assertEqual(pending.failed_attempts, 5)

        # Even submitting the real OTP afterward is rejected
        retry_real = self.client.post(
            self.register_verify_url,
            {"email": "lockout@lpu.in", "otp": pending.otp},
            format="json",
        )
        self.assertEqual(retry_real.status_code, status.HTTP_400_BAD_REQUEST)

        # 2. Password reset OTP lockout after 5 wrong tries
        User.objects.create_user(email="resetlock@lpu.in", password="StrongPass@123")
        self.client.post(self.reset_request_url, {"email": "resetlock@lpu.in"}, format="json")
        reset_rec = PasswordResetOTP.objects.get(email="resetlock@lpu.in", is_used=False)
        wrong_reset_otp = "000000" if reset_rec.otp != "000000" else "999999"

        for _ in range(4):
            r = self.client.post(
                self.reset_verify_url,
                {"email": "resetlock@lpu.in", "otp": wrong_reset_otp},
                format="json",
            )
            self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)

        locked_reset = self.client.post(
            self.reset_verify_url,
            {"email": "resetlock@lpu.in", "otp": wrong_reset_otp},
            format="json",
        )
        self.assertEqual(locked_reset.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_login_and_otp_rate_limiting(self):
        User.objects.create_user(email="throttle@lpu.in", password="StrongPass@123")

        # Exceed login rate limit (15/minute)
        for _ in range(15):
            r = self.client.post(
                self.login_url,
                {"identifier": "throttle@lpu.in", "password": "WrongPassword@999"},
                format="json",
            )
            self.assertEqual(r.status_code, status.HTTP_401_UNAUTHORIZED)

        throttled_login = self.client.post(
            self.login_url,
            {"identifier": "throttle@lpu.in", "password": "WrongPassword@999"},
            format="json",
        )
        self.assertEqual(throttled_login.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

        # Exceed OTP send rate limit (6/minute)
        for _ in range(6):
            r = self.client.post(
                self.reset_request_url,
                {"email": "throttle@lpu.in"},
                format="json",
            )
            self.assertEqual(r.status_code, status.HTTP_200_OK)

        throttled_otp = self.client.post(
            self.reset_request_url,
            {"email": "throttle@lpu.in"},
            format="json",
        )
        self.assertEqual(throttled_otp.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_registration_validation_and_optional_domain_policy(self):
        # Short password, invalid mobile, missing hostel/room rejected cleanly
        bad = self.client.post(
            self.register_url,
            {
                "fullName": "Test Student",
                "regNo": "123",
                "email": "student.bad@lpu.in",
                "mobile": "12345",
                "hostel": "",
                "room": "",
                "password": "short",
                "confirmPassword": "short",
            },
            format="json",
        )
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

        # Optional email domain whitelist
        with override_settings(ALLOWED_EMAIL_DOMAINS=["lpu.in", "lpu.co.in"]):
            non_lpu = self.client.post(
                self.register_url,
                {
                    "fullName": "External User",
                    "regNo": "12277777",
                    "email": "user@gmail.com",
                    "mobile": "9876543210",
                    "hostel": "BH-4",
                    "room": "B-214",
                    "password": "StrongPass@123",
                    "confirmPassword": "StrongPass@123",
                },
                format="json",
            )
            self.assertEqual(non_lpu.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn("email", non_lpu.data)

    def test_settings_has_no_hardcoded_insecure_secret_key(self):
        settings_text = (Path(settings.BASE_DIR) / "Project" / "settings.py").read_text(
            encoding="utf-8"
        )
        self.assertNotIn("django-insecure-", settings_text)

    def test_otp_registration_links_vacant_matching_room_allocation(self):
        from hostels.models import Block, Hostel, Room, RoomAllocation

        bh5 = Hostel.objects.create(name="Boys Hostel 5", code="BH-5", gender_policy="BOYS")
        blk = Block.objects.create(hostel=bh5, name="Block B", code="B")
        room = Room.objects.create(block=blk, room_number="B-602", floor=6, capacity=2)

        res = self.client.post(
            reverse("register"),
            {
                "fullName": "Auto Linked Student",
                "regNo": "12399999",
                "email": "autolink@lpu.in",
                "mobile": "9876501234",
                "hostel": "BH-5",
                "room": "B-602",
                "password": "StrongPass@123",
                "confirmPassword": "StrongPass@123",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        otp = PendingRegistrationOTP.objects.get(email="autolink@lpu.in").otp
        verify = self.client.post(
            reverse("register_verify_otp"),
            {"email": "autolink@lpu.in", "otp": otp},
            format="json",
        )
        self.assertEqual(verify.status_code, status.HTTP_201_CREATED)
        student = User.objects.get(email="autolink@lpu.in")
        self.assertTrue(
            RoomAllocation.objects.filter(
                student=student, room=room, status=RoomAllocation.AllocationStatus.ACTIVE
            ).exists()
        )

    def test_health_check_endpoint_returns_ok_unauthenticated(self):
        self.client.force_authenticate(user=None)
        for route_name in ("api-root", "api-health"):
            res = self.client.get(reverse(route_name))
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.data["status"], "ok")
            self.assertEqual(res.data["database"], "connected")



