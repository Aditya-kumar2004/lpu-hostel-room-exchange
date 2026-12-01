from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from exchanges.models import AuditLog
from hostels.models import Block, Hostel, Room, RoomAllocation
from .models import PolicyConfig, StudentStanding

User = get_user_model()


class PoliciesApiTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            email="admin.policy@lpu.co.in",
            password="Password@123",
            first_name="Ankit",
            last_name="Verma",
            reg_no="HA200",
            role="HOSTEL_ADMIN",
        )
        self.chief = User.objects.create_user(
            email="chief.policy@lpu.co.in",
            password="Password@123",
            first_name="Harpreet",
            last_name="Singh",
            reg_no="CW200",
            role="CHIEF_WARDEN",
        )
        self.warden_bh5 = User.objects.create_user(
            email="warden.bh5.policy@lpu.co.in",
            password="Password@123",
            first_name="Rakesh",
            last_name="Sharma",
            reg_no="W500",
            role="WARDEN",
            hostel="BH-5",
        )
        self.student_bh5 = User.objects.create_user(
            email="student.bh5@lpu.in",
            password="Password@123",
            first_name="Aditya",
            last_name="Kumar",
            reg_no="12318504",
            role="STUDENT",
            hostel="BH-5",
            room="B-602",
        )
        self.student_gh1 = User.objects.create_user(
            email="student.gh1@lpu.in",
            password="Password@123",
            first_name="Priya",
            last_name="Nair",
            reg_no="12215682",
            role="STUDENT",
            hostel="GH-1",
            room="C-310",
        )

        self.bh5 = Hostel.objects.create(name="Boys Hostel 5", code="BH-5", gender_policy="BOYS")
        self.gh1 = Hostel.objects.create(name="Girls Hostel 1", code="GH-1", gender_policy="GIRLS")
        block_b = Block.objects.create(hostel=self.bh5, name="Block B", code="B")
        block_c = Block.objects.create(hostel=self.gh1, name="Block C", code="C")
        room_bh5 = Room.objects.create(block=block_b, room_number="B-602", floor=6, capacity=2)
        room_gh1 = Room.objects.create(block=block_c, room_number="C-310", floor=3, capacity=2)
        RoomAllocation.objects.create(student=self.student_bh5, room=room_bh5)
        RoomAllocation.objects.create(student=self.student_gh1, room=room_gh1)

        self.config_url = reverse("policy-config")
        self.standings_url = reverse("student-standing-list")

    def test_policy_config_auto_initializes_and_only_hostel_admin_can_update(self):
        self.client.force_authenticate(user=self.student_bh5)
        get_res = self.client.get(self.config_url)
        self.assertEqual(get_res.status_code, status.HTTP_200_OK)
        self.assertEqual(get_res.data["max_chain_length"], 5)
        self.assertEqual(get_res.data["cooling_off_days"], 30)

        for non_admin in (self.student_bh5, self.warden_bh5, self.chief):
            self.client.force_authenticate(user=non_admin)
            deny = self.client.patch(self.config_url, {"max_chain_length": 4}, format="json")
            self.assertEqual(deny.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin)
        invalid_low = self.client.patch(self.config_url, {"max_chain_length": 2}, format="json")
        self.assertEqual(invalid_low.status_code, status.HTTP_400_BAD_REQUEST)

        invalid_high = self.client.patch(self.config_url, {"max_chain_length": 6}, format="json")
        self.assertEqual(invalid_high.status_code, status.HTTP_400_BAD_REQUEST)

        ok_res = self.client.patch(
            self.config_url,
            {
                "max_chain_length": 4,
                "cooling_off_days": 14,
                "proposal_validity_hours": 72,
                "enforce_same_room_type": True,
            },
            format="json",
        )
        self.assertEqual(ok_res.status_code, status.HTTP_200_OK)
        policy = PolicyConfig.get_active()
        self.assertEqual(policy.max_chain_length, 4)
        self.assertEqual(policy.cooling_off_days, 14)
        self.assertEqual(policy.proposal_validity_hours, 72)
        self.assertTrue(policy.enforce_same_room_type)
        self.assertEqual(policy.updated_by, self.admin)
        self.assertTrue(AuditLog.objects.filter(action="POLICY_UPDATED").exists())

    def test_student_standings_validation_and_warden_hostel_isolation(self):
        # Student forbidden from standings and audit logs
        self.client.force_authenticate(user=self.student_bh5)
        self.assertEqual(
            self.client.get(self.standings_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(reverse("exchange-audit-logs")).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Warden only sees BH-5 students and cannot modify GH-1 students
        self.client.force_authenticate(user=self.warden_bh5)
        list_res = self.client.get(self.standings_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual([r["student_email"] for r in list_res.data], ["student.bh5@lpu.in"])

        gh1_detail = reverse("student-standing-detail", kwargs={"student_id": self.student_gh1.id})
        self.assertEqual(self.client.get(gh1_detail).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.patch(gh1_detail, {"manual_block": True}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Warden can flag BH-5 student dues
        bh5_detail = reverse("student-standing-detail", kwargs={"student_id": self.student_bh5.id})
        due_res = self.client.patch(
            bh5_detail,
            {"outstanding_fee_amount": "2500.00"},
            format="json",
        )
        self.assertEqual(due_res.status_code, status.HTTP_200_OK)
        self.assertFalse(due_res.data["fee_cleared"])

        # Cannot set fee_cleared=True while explicitly leaving outstanding_fee_amount > 0
        bad_clear = self.client.patch(
            bh5_detail,
            {"fee_cleared": True, "outstanding_fee_amount": "100.00"},
            format="json",
        )
        self.assertEqual(bad_clear.status_code, status.HTTP_400_BAD_REQUEST)

        # Setting fee_cleared=True alone automatically resets outstanding_fee_amount to 0.00
        cleared = self.client.patch(bh5_detail, {"fee_cleared": True}, format="json")
        self.assertEqual(cleared.status_code, status.HTTP_200_OK)
        standing = StudentStanding.objects.get(student=self.student_bh5)
        self.assertEqual(standing.outstanding_fee_amount, Decimal("0.00"))

        # Chief Warden can read standings & audit logs, cannot mutate standing
        self.client.force_authenticate(user=self.chief)
        self.assertEqual(self.client.get(self.standings_url).status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.patch(bh5_detail, {"has_disciplinary_hold": True}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        audit_res = self.client.get(reverse("exchange-audit-logs"))
        self.assertEqual(audit_res.status_code, status.HTTP_200_OK)
        self.assertTrue(any(row["action"] == "STUDENT_STANDING_UPDATED" for row in audit_res.data))
