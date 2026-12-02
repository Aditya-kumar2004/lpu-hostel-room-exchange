from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from hostels.models import Block, Hostel, Room, RoomAllocation
from policies.models import PolicyConfig, StudentStanding
from .models import ApprovalRecord, ExchangeRequest, MatchProposal, ProposalParticipant, TransferRecord

User = get_user_model()


class EligibilityEngineTests(APITestCase):
    def setUp(self):
        self.policy = PolicyConfig.get_active()
        self.bh5 = Hostel.objects.create(name="Boys Hostel 5", code="BH-5", gender_policy="BOYS")
        self.bh4 = Hostel.objects.create(name="Boys Hostel 4", code="BH-4", gender_policy="BOYS")
        self.gh1 = Hostel.objects.create(name="Girls Hostel 1", code="GH-1", gender_policy="GIRLS")
        self.ih = Hostel.objects.create(name="International Hostel", code="IH-1", gender_policy="COED")

        self.b5 = Block.objects.create(hostel=self.bh5, name="Block B", code="B")
        self.b4 = Block.objects.create(hostel=self.bh4, name="Block A", code="A")
        self.g1 = Block.objects.create(hostel=self.gh1, name="Block C", code="C")
        self.ih_block = Block.objects.create(hostel=self.ih, name="Block I", code="I")

        self.room_bh5_1 = Room.objects.create(
            block=self.b5, room_number="B-101", floor=1, capacity=2, room_type=Room.RoomType.DOUBLE
        )
        self.room_bh5_2 = Room.objects.create(
            block=self.b5, room_number="B-102", floor=1, capacity=2, room_type=Room.RoomType.SINGLE
        )
        self.room_bh4 = Room.objects.create(
            block=self.b4, room_number="A-201", floor=2, capacity=2, room_type=Room.RoomType.DOUBLE
        )
        self.room_gh1 = Room.objects.create(
            block=self.g1, room_number="C-301", floor=3, capacity=2, room_type=Room.RoomType.DOUBLE
        )
        self.room_ih = Room.objects.create(
            block=self.ih_block, room_number="I-101", floor=1, capacity=2, room_type=Room.RoomType.DOUBLE
        )

        self.student = User.objects.create_user(
            email="elig.student@lpu.in",
            password="Password@123",
            first_name="Aarav",
            last_name="Verma",
            reg_no="12300001",
            role="STUDENT",
            hostel="BH-5",
            room="B-101",
        )
        self.unallocated_student = User.objects.create_user(
            email="unalloc.student@lpu.in",
            password="Password@123",
            first_name="Rohan",
            last_name="Gupta",
            reg_no="12300002",
            role="STUDENT",
            hostel="BH-5",
            room="",
        )
        self.peer_student = User.objects.create_user(
            email="peer.bh4@lpu.in",
            password="Password@123",
            first_name="Kabir",
            last_name="Mehta",
            reg_no="12300003",
            role="STUDENT",
            hostel="BH-4",
            room="A-201",
        )
        self.warden_bh5 = User.objects.create_user(
            email="warden.bh5.elig@lpu.co.in",
            password="Password@123",
            first_name="Warden",
            last_name="Five",
            reg_no="W501",
            role="WARDEN",
            hostel="BH-5",
        )
        self.approver = User.objects.create_user(
            email="chief.elig@lpu.co.in",
            password="Password@123",
            first_name="Chief",
            last_name="Warden",
            reg_no="CW501",
            role="CHIEF_WARDEN",
        )

        RoomAllocation.objects.create(student=self.student, room=self.room_bh5_1)
        RoomAllocation.objects.create(student=self.peer_student, room=self.room_bh4)

        self.eligibility_url = reverse("exchange-eligibility")

    def test_eligible_student_and_unallocated_or_staff_checks(self):
        self.client.force_authenticate(user=self.student)
        res = self.client.get(self.eligibility_url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.data["eligible"])
        self.assertEqual(res.data["reasons"], [])
        self.assertEqual(res.data["active_allocation"]["room_number"], "B-101")

        # Unallocated student is blocked
        self.client.force_authenticate(user=self.unallocated_student)
        unalloc_res = self.client.get(self.eligibility_url)
        self.assertFalse(unalloc_res.data["eligible"])
        self.assertIn("NO_ACTIVE_ALLOCATION", [r["code"] for r in unalloc_res.data["reasons"]])

        # Warden cannot check cross-hostel student eligibility, can check BH-5 student
        self.client.force_authenticate(user=self.warden_bh5)
        self.assertEqual(
            self.client.get(f"{self.eligibility_url}?student_id={self.peer_student.id}").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        bh5_check = self.client.get(f"{self.eligibility_url}?student_id={self.student.id}")
        self.assertEqual(bh5_check.status_code, status.HTTP_200_OK)
        self.assertTrue(bh5_check.data["eligible"])

    def test_fee_disciplinary_manual_and_cooling_off_rules(self):
        self.client.force_authenticate(user=self.student)

        standing = StudentStanding.objects.create(
            student=self.student,
            fee_cleared=False,
            outstanding_fee_amount=Decimal("4200.00"),
            has_disciplinary_hold=True,
            disciplinary_remarks="Late curfew notice pending.",
            manual_block=True,
            manual_block_reason="Administrative review",
        )

        res = self.client.get(self.eligibility_url)
        codes = [r["code"] for r in res.data["reasons"]]
        self.assertFalse(res.data["eligible"])
        self.assertIn("FEE_DUES_PENDING", codes)
        self.assertIn("DISCIPLINARY_HOLD", codes)
        self.assertIn("MANUAL_HOLD", codes)

        # Admin toggles off fee & disciplinary checks and clears manual block
        self.policy.require_fee_clearance = False
        self.policy.require_no_disciplinary_hold = False
        self.policy.save()
        standing.manual_block = False
        standing.save()

        res_relaxed = self.client.get(self.eligibility_url)
        self.assertTrue(res_relaxed.data["eligible"])

        # Cooling-off period blocks student with recent TransferRecord
        proposal = MatchProposal.objects.create(
            proposal_type=MatchProposal.ProposalType.DIRECT,
            cycle_length=2,
            cycle_signature="sig-cooling-test",
            status=MatchProposal.ProposalStatus.APPROVED,
            expires_at=timezone.now() + timedelta(hours=24),
        )
        transfer = TransferRecord.objects.create(
            proposal=proposal,
            student=self.student,
            from_room=self.room_bh4,
            to_room=self.room_bh5_1,
            approved_by=self.approver,
            approval_remarks="Approved.",
        )
        cool_res = self.client.get(self.eligibility_url)
        self.assertFalse(cool_res.data["eligible"])
        self.assertIn("COOLING_OFF_ACTIVE", [r["code"] for r in cool_res.data["reasons"]])
        self.assertIsNotNone(cool_res.data["cooling_off_until"])

        # Backdate transfer past 30-day cooling-off window -> eligible again
        TransferRecord.objects.filter(pk=transfer.pk).update(
            transferred_at=timezone.now() - timedelta(days=31)
        )
        after_cool = self.client.get(self.eligibility_url)
        self.assertTrue(after_cool.data["eligible"])

    def test_active_quota_and_target_preference_policy_checks(self):
        self.client.force_authenticate(user=self.student)

        # Target validation: same room, cross-hostel opt-in, gender policy, and room type parity
        same_room = self.client.post(
            self.eligibility_url,
            {"desired_room_id": self.room_bh5_1.id},
            format="json",
        )
        self.assertIn("SAME_ROOM_REQUEST", [r["code"] for r in same_room.data["reasons"]])

        cross_without_opt_in = self.client.post(
            self.eligibility_url,
            {"desired_room_id": self.room_bh4.id, "allow_cross_hostel": False},
            format="json",
        )
        self.assertIn(
            "CROSS_HOSTEL_OPT_IN_REQUIRED",
            [r["code"] for r in cross_without_opt_in.data["reasons"]],
        )

        cross_boys_ok = self.client.post(
            self.eligibility_url,
            {"desired_room_id": self.room_bh4.id, "allow_cross_hostel": True},
            format="json",
        )
        self.assertTrue(cross_boys_ok.data["eligible"])

        coed_ok = self.client.post(
            self.eligibility_url,
            {"desired_room_id": self.room_ih.id, "allow_cross_hostel": True},
            format="json",
        )
        self.assertTrue(coed_ok.data["eligible"])

        gender_bad = self.client.post(
            self.eligibility_url,
            {"desired_room_id": self.room_gh1.id, "allow_cross_hostel": True},
            format="json",
        )
        self.assertIn("GENDER_POLICY_MISMATCH", [r["code"] for r in gender_bad.data["reasons"]])

        # Same room-type enforcement & global cross-hostel disable
        self.policy.enforce_same_room_type = True
        self.policy.allow_cross_hostel_exchanges = False
        self.policy.save()
        strict_res = self.client.post(
            self.eligibility_url,
            {"desired_room_id": self.room_bh5_2.id},
            format="json",
        )
        self.assertIn("ROOM_TYPE_MISMATCH", [r["code"] for r in strict_res.data["reasons"]])

        cross_disabled = self.client.post(
            self.eligibility_url,
            {"desired_room_id": self.room_bh4.id, "allow_cross_hostel": True},
            format="json",
        )
        self.assertIn(
            "CROSS_HOSTEL_POLICY_DISABLED",
            [r["code"] for r in cross_disabled.data["reasons"]],
        )

        # Open exchange request uses quota, unless ignore_request_id passed; active proposal locks student
        req = ExchangeRequest.objects.create(
            student=self.student,
            current_room=self.room_bh5_1,
            desired_room=self.room_bh5_2,
            status=ExchangeRequest.RequestStatus.OPEN,
        )
        quota_res = self.client.get(self.eligibility_url)
        self.assertFalse(quota_res.data["eligible"])
        self.assertIn("MAX_ACTIVE_REQUESTS_REACHED", [r["code"] for r in quota_res.data["reasons"]])

        edit_check = self.client.post(
            self.eligibility_url,
            {"ignore_request_id": req.id},
            format="json",
        )
        self.assertTrue(edit_check.data["eligible"])

        proposal = MatchProposal.objects.create(
            proposal_type=MatchProposal.ProposalType.DIRECT,
            cycle_length=2,
            cycle_signature="sig-active-lock",
            status=MatchProposal.ProposalStatus.PENDING_ACCEPTANCE,
            expires_at=timezone.now() + timedelta(hours=24),
        )
        ProposalParticipant.objects.create(
            proposal=proposal,
            exchange_request=req,
            student=self.student,
            sequence_order=0,
            from_room=self.room_bh5_1,
            to_room=self.room_bh5_2,
        )
        locked = self.client.post(
            self.eligibility_url,
            {"ignore_request_id": req.id},
            format="json",
        )
        self.assertFalse(locked.data["eligible"])
        self.assertIn("ACTIVE_PROPOSAL_EXISTS", [r["code"] for r in locked.data["reasons"]])


class ExchangeRequestsAndMatchingTests(APITestCase):
    def setUp(self):
        self.policy = PolicyConfig.get_active()
        self.bh5 = Hostel.objects.create(name="Boys Hostel 5", code="BH-5", gender_policy="BOYS")
        self.bh4 = Hostel.objects.create(name="Boys Hostel 4", code="BH-4", gender_policy="BOYS")
        self.b5 = Block.objects.create(hostel=self.bh5, name="Block B", code="B")
        self.b4 = Block.objects.create(hostel=self.bh4, name="Block A", code="A")

        self.warden_bh5 = User.objects.create_user(
            email="warden.bh5.m@lpu.co.in",
            password="Password@123",
            first_name="Rakesh",
            last_name="Sharma",
            reg_no="W600",
            role="WARDEN",
            hostel="BH-5",
        )
        self.admin = User.objects.create_user(
            email="admin.m@lpu.co.in",
            password="Password@123",
            first_name="Ankit",
            last_name="Verma",
            reg_no="HA600",
            role="HOSTEL_ADMIN",
        )

        self.rooms = []
        self.students = []
        for idx in range(7):
            room = Room.objects.create(
                block=self.b5,
                room_number=f"B-70{idx}",
                floor=7,
                capacity=2,
                room_type=Room.RoomType.DOUBLE,
            )
            student = User.objects.create_user(
                email=f"mstudent{idx}@lpu.in",
                password="Password@123",
                first_name=f"Student{idx}",
                last_name="LPU",
                reg_no=f"124000{idx}",
                role="STUDENT",
                hostel="BH-5",
                room=room.room_number,
            )
            RoomAllocation.objects.create(student=student, room=room)
            self.rooms.append(room)
            self.students.append(student)

        self.bh4_room_1 = Room.objects.create(block=self.b4, room_number="A-101", floor=1, capacity=2)
        self.bh4_room_2 = Room.objects.create(block=self.b4, room_number="A-102", floor=1, capacity=2)
        self.bh4_s1 = User.objects.create_user(
            email="bh4s1@lpu.in",
            password="Password@123",
            first_name="BH4One",
            reg_no="1241001",
            role="STUDENT",
            hostel="BH-4",
            room="A-101",
        )
        self.bh4_s2 = User.objects.create_user(
            email="bh4s2@lpu.in",
            password="Password@123",
            first_name="BH4Two",
            reg_no="1241002",
            role="STUDENT",
            hostel="BH-4",
            room="A-102",
        )
        RoomAllocation.objects.create(student=self.bh4_s1, room=self.bh4_room_1)
        RoomAllocation.objects.create(student=self.bh4_s2, room=self.bh4_room_2)

        self.req_list_url = reverse("exchange-request-list-create")
        self.run_match_url = reverse("exchange-matching-run")
        self.proposals_url = reverse("exchange-proposal-list")

    def test_student_create_edit_withdraw_and_expiry_lifecycle(self):
        # Staff cannot submit student exchange requests
        self.client.force_authenticate(user=self.admin)
        self.assertEqual(
            self.client.post(
                self.req_list_url,
                {"desired_room": self.rooms[1].id},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Student with fee dues is blocked by EligibilityService
        StudentStanding.objects.create(
            student=self.students[0],
            fee_cleared=False,
            outstanding_fee_amount=Decimal("1000.00"),
        )
        self.client.force_authenticate(user=self.students[0])
        blocked = self.client.post(
            self.req_list_url,
            {"desired_room": self.rooms[1].id, "reason": "Move near friend"},
            format="json",
        )
        self.assertEqual(blocked.status_code, status.HTTP_400_BAD_REQUEST)

        # Clear fee dues -> creates OPEN request
        StudentStanding.objects.filter(student=self.students[0]).update(
            fee_cleared=True, outstanding_fee_amount=Decimal("0.00")
        )
        created = self.client.post(
            self.req_list_url,
            {"desired_room": self.rooms[1].id, "reason": "Move near friend"},
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        req_id = created.data["id"]

        # Quota of 1 blocks duplicate open request
        second = self.client.post(
            self.req_list_url,
            {"desired_room": self.rooms[2].id},
            format="json",
        )
        self.assertEqual(second.status_code, status.HTTP_400_BAD_REQUEST)

        # Student edits open request
        detail_url = reverse("exchange-request-detail", kwargs={"pk": req_id})
        edited = self.client.patch(
            detail_url,
            {"desired_room": self.rooms[2].id, "reason": "Updated target room"},
            format="json",
        )
        self.assertEqual(edited.status_code, status.HTTP_200_OK)
        self.assertEqual(edited.data["desired_room"], self.rooms[2].id)

        # Withdraw marks WITHDRAWN and restores quota
        withdraw_url = reverse("exchange-request-withdraw", kwargs={"pk": req_id})
        wd = self.client.post(withdraw_url, {}, format="json")
        self.assertEqual(wd.status_code, status.HTTP_200_OK)
        self.assertEqual(wd.data["status"], ExchangeRequest.RequestStatus.WITHDRAWN)

        recreated = self.client.post(
            self.req_list_url,
            {"desired_room": self.rooms[3].id},
            format="json",
        )
        self.assertEqual(recreated.status_code, status.HTTP_201_CREATED)

        # Backdated expiry automatically expires overdue OPEN request on list
        ExchangeRequest.objects.filter(pk=recreated.data["id"]).update(
            expires_at=timezone.now() - timedelta(minutes=5)
        )
        listed = self.client.get(self.req_list_url)
        statuses = {item["id"]: item["status"] for item in listed.data}
        self.assertEqual(statuses[recreated.data["id"]], ExchangeRequest.RequestStatus.EXPIRED)

    def test_2_3_4_5_party_cycles_policy_cap_and_duplicate_prevention(self):
        # Set up 2-party direct swap (s0 <-> s1) AND 5-party cycle (s2 -> s3 -> s4 -> s5 -> s6 -> s2)
        expires = timezone.now() + timedelta(days=15)
        r0 = ExchangeRequest.objects.create(
            student=self.students[0], current_room=self.rooms[0], desired_room=self.rooms[1], expires_at=expires
        )
        r1 = ExchangeRequest.objects.create(
            student=self.students[1], current_room=self.rooms[1], desired_room=self.rooms[0], expires_at=expires
        )
        five_reqs = []
        for idx, offset in enumerate([2, 3, 4, 5, 6]):
            nxt = [2, 3, 4, 5, 6][(idx + 1) % 5]
            five_reqs.append(
                ExchangeRequest.objects.create(
                    student=self.students[offset],
                    current_room=self.rooms[offset],
                    desired_room=self.rooms[nxt],
                    expires_at=expires,
                )
            )

        # When max_chain_length=3: only the 2-party direct swap matches; 5-party waits
        self.policy.max_chain_length = 3
        self.policy.save()
        self.client.force_authenticate(user=self.admin)
        run_cap3 = self.client.post(self.run_match_url, {"dry_run": False}, format="json")
        self.assertEqual(run_cap3.status_code, status.HTTP_200_OK)
        self.assertEqual(run_cap3.data["proposals_created"], 1)
        self.assertEqual(run_cap3.data["proposals"][0]["proposal_type"], "DIRECT")
        self.assertEqual(MatchProposal.objects.count(), 1)
        r0.refresh_from_db()
        r1.refresh_from_db()
        self.assertEqual(r0.status, ExchangeRequest.RequestStatus.MATCHED)
        self.assertEqual(r1.status, ExchangeRequest.RequestStatus.MATCHED)

        # Raising max_chain_length=5 matches the 5-party cycle and never duplicates DIRECT
        self.policy.max_chain_length = 5
        self.policy.save()
        run_cap5 = self.client.post(self.run_match_url, {"dry_run": False}, format="json")
        self.assertEqual(run_cap5.status_code, status.HTTP_200_OK)
        self.assertEqual(run_cap5.data["proposals_created"], 1)
        self.assertEqual(run_cap5.data["proposals"][0]["proposal_type"], "CYCLE_5")
        self.assertEqual(len(run_cap5.data["proposals"][0]["steps"]), 5)
        self.assertEqual(MatchProposal.objects.count(), 2)

        # Re-running produces 0 duplicates
        rerun = self.client.post(self.run_match_url, {"dry_run": False}, format="json")
        self.assertEqual(rerun.data["proposals_created"], 0)

        # Student sees their own proposals and receives EXCHANGE_MATCH notification
        self.client.force_authenticate(user=self.students[2])
        my_props = self.client.get(self.proposals_url)
        self.assertEqual(my_props.status_code, status.HTTP_200_OK)
        self.assertEqual(len(my_props.data), 1)
        self.assertEqual(my_props.data[0]["proposal_type"], "CYCLE_5")

    def test_three_and_four_party_cycles_and_warden_scope(self):
        expires = timezone.now() + timedelta(days=15)
        for idx, u_idx in enumerate([0, 1, 2]):
            nxt = [0, 1, 2][(idx + 1) % 3]
            ExchangeRequest.objects.create(
                student=self.students[u_idx],
                current_room=self.rooms[u_idx],
                desired_room=self.rooms[nxt],
                expires_at=expires,
            )
        for idx, u_idx in enumerate([3, 4, 5, 6]):
            nxt = [3, 4, 5, 6][(idx + 1) % 4]
            ExchangeRequest.objects.create(
                student=self.students[u_idx],
                current_room=self.rooms[u_idx],
                desired_room=self.rooms[nxt],
                expires_at=expires,
            )
        # Separate BH-4 2-party cycle outside BH-5 Warden's scope
        ExchangeRequest.objects.create(
            student=self.bh4_s1,
            current_room=self.bh4_room_1,
            desired_room=self.bh4_room_2,
            expires_at=expires,
        )
        ExchangeRequest.objects.create(
            student=self.bh4_s2,
            current_room=self.bh4_room_2,
            desired_room=self.bh4_room_1,
            expires_at=expires,
        )

        # Student dry-run preview on request matches endpoint
        s0_req = ExchangeRequest.objects.get(student=self.students[0])
        self.client.force_authenticate(user=self.students[0])
        preview = self.client.get(reverse("exchange-request-matches", kwargs={"pk": s0_req.id}))
        self.assertEqual(preview.status_code, status.HTTP_200_OK)
        self.assertEqual(preview.data["cycles_found"], 1)
        self.assertEqual(preview.data["proposals"][0]["proposal_type"], "CYCLE_3")

        # BH-5 Warden runs matching -> only matches BH-5 3-party + 4-party cycles, leaves BH-4 untouched
        self.client.force_authenticate(user=self.warden_bh5)
        w_run = self.client.post(self.run_match_url, {"dry_run": False}, format="json")
        self.assertEqual(w_run.status_code, status.HTTP_200_OK)
        self.assertEqual(w_run.data["proposals_created"], 2)
        types = {p["proposal_type"] for p in w_run.data["proposals"]}
        self.assertEqual(types, {"CYCLE_3", "CYCLE_4"})
        self.assertEqual(
            ExchangeRequest.objects.filter(student=self.bh4_s1).first().status,
            ExchangeRequest.RequestStatus.OPEN,
        )


class MatchingScaleBenchmarkTests(APITestCase):
    def test_matching_engine_2000_open_requests_completes_under_5_seconds(self):
        import time
        from django.contrib.auth.hashers import make_password
        from exchanges.services.matcher import MatchingEngine

        PolicyConfig.get_active()
        hostel = Hostel.objects.create(name="Scale Boys Hostel", code="BH-9", gender_policy="BOYS")
        block = Block.objects.create(hostel=hostel, name="Block S", code="S")

        total = 2000
        rooms = Room.objects.bulk_create(
            [
                Room(
                    block=block,
                    room_number=f"S-{i:04d}",
                    floor=i % 10,
                    capacity=2,
                    room_type=Room.RoomType.DOUBLE,
                )
                for i in range(total)
            ],
            batch_size=500,
        )
        pw_hash = make_password("Bench@123")
        users = User.objects.bulk_create(
            [
                User(
                    email=f"bench{i:04d}@lpu.in",
                    password=pw_hash,
                    first_name=f"Bench{i}",
                    reg_no=f"240{i:05d}",
                    role="STUDENT",
                    hostel="BH-9",
                    room=rooms[i].room_number,
                    is_active=True,
                )
                for i in range(total)
            ],
            batch_size=500,
        )
        allocs = RoomAllocation.objects.bulk_create(
            [
                RoomAllocation(student=users[i], room=rooms[i], status=RoomAllocation.AllocationStatus.ACTIVE)
                for i in range(total)
            ],
            batch_size=500,
        )

        expires = timezone.now() + timedelta(days=30)
        reqs = []
        cursor = 0
        # 250 2-cycles = 500 requests
        for _ in range(250):
            a, b = cursor, cursor + 1
            reqs.append(ExchangeRequest(request_code=f"REQ-B-{a:04d}", student=users[a], current_allocation=allocs[a], current_room=rooms[a], desired_room=rooms[b], expires_at=expires))
            reqs.append(ExchangeRequest(request_code=f"REQ-B-{b:04d}", student=users[b], current_allocation=allocs[b], current_room=rooms[b], desired_room=rooms[a], expires_at=expires))
            cursor += 2
        # 150 3-cycles = 450 requests
        for _ in range(150):
            grp = [cursor, cursor + 1, cursor + 2]
            for k in range(3):
                u, v = grp[k], grp[(k + 1) % 3]
                reqs.append(ExchangeRequest(request_code=f"REQ-B-{u:04d}", student=users[u], current_allocation=allocs[u], current_room=rooms[u], desired_room=rooms[v], expires_at=expires))
            cursor += 3
        # 100 4-cycles = 400 requests
        for _ in range(100):
            grp = [cursor, cursor + 1, cursor + 2, cursor + 3]
            for k in range(4):
                u, v = grp[k], grp[(k + 1) % 4]
                reqs.append(ExchangeRequest(request_code=f"REQ-B-{u:04d}", student=users[u], current_allocation=allocs[u], current_room=rooms[u], desired_room=rooms[v], expires_at=expires))
            cursor += 4
        # 70 5-cycles = 350 requests
        for _ in range(70):
            grp = [cursor + j for j in range(5)]
            for k in range(5):
                u, v = grp[k], grp[(k + 1) % 5]
                reqs.append(ExchangeRequest(request_code=f"REQ-B-{u:04d}", student=users[u], current_allocation=allocs[u], current_room=rooms[u], desired_room=rooms[v], expires_at=expires))
            cursor += 5
        # Remaining 300 broad hostel-preference requests = 2000 total
        while cursor < total:
            reqs.append(ExchangeRequest(request_code=f"REQ-B-{cursor:04d}", student=users[cursor], current_allocation=allocs[cursor], current_room=rooms[cursor], preferred_hostel=hostel, expires_at=expires))
            cursor += 1

        ExchangeRequest.objects.bulk_create(reqs, batch_size=500)

        t0 = time.perf_counter()
        result = MatchingEngine.run(dry_run=False)
        elapsed = time.perf_counter() - t0

        self.assertEqual(result["open_requests_scanned"], 2000)
        self.assertLess(elapsed, 5.0, f"Matching took {elapsed:.3f}s (> 5s limit)")
        self.assertGreaterEqual(result["proposals_created"], 570)
        types = {p["proposal_type"] for p in result["proposals"]}
        self.assertTrue({"DIRECT", "CYCLE_3", "CYCLE_4", "CYCLE_5"}.issubset(types))
        self.assertEqual(MatchProposal.objects.count(), result["proposals_created"])


from django.core import mail
from django.test import override_settings
from notifications.models import Notification


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class ProposalAcceptanceWorkflowTests(APITestCase):
    def setUp(self):
        self.policy = PolicyConfig.get_active()
        self.bh5 = Hostel.objects.create(name="Boys Hostel 5", code="BH-5", gender_policy="BOYS")
        self.bh4 = Hostel.objects.create(name="Boys Hostel 4", code="BH-4", gender_policy="BOYS")
        self.b5 = Block.objects.create(hostel=self.bh5, name="Block B", code="B")
        self.b4 = Block.objects.create(hostel=self.bh4, name="Block A", code="A")

        self.warden_bh5 = User.objects.create_user(
            email="warden.bh5.prop@lpu.co.in",
            password="Password@123",
            first_name="Warden",
            last_name="BH5",
            reg_no="W700",
            role="WARDEN",
            hostel="BH-5",
        )
        self.chief = User.objects.create_user(
            email="chief.prop@lpu.co.in",
            password="Password@123",
            first_name="Chief",
            last_name="Warden",
            reg_no="CW700",
            role="CHIEF_WARDEN",
        )
        self.outsider = User.objects.create_user(
            email="outsider@lpu.in",
            password="Password@123",
            first_name="Outsider",
            reg_no="1250099",
            role="STUDENT",
            hostel="BH-5",
        )

        self.rooms = []
        self.students = []
        for idx in range(3):
            room = Room.objects.create(block=self.b5, room_number=f"B-80{idx}", floor=8, capacity=2)
            student = User.objects.create_user(
                email=f"prop{idx}@lpu.in",
                password="Password@123",
                first_name=f"Prop{idx}",
                last_name="Student",
                reg_no=f"125000{idx}",
                role="STUDENT",
                hostel="BH-5",
                room=room.room_number,
            )
            RoomAllocation.objects.create(student=student, room=room)
            self.rooms.append(room)
            self.students.append(student)

        self.room_bh4 = Room.objects.create(block=self.b4, room_number="A-801", floor=8, capacity=2)
        self.student_bh4 = User.objects.create_user(
            email="propbh4@lpu.in",
            password="Password@123",
            first_name="PropBH4",
            reg_no="1250009",
            role="STUDENT",
            hostel="BH-4",
            room="A-801",
        )
        RoomAllocation.objects.create(student=self.student_bh4, room=self.room_bh4)

    def _create_3_party_proposal(self):
        from exchanges.services.matcher import MatchingEngine

        expires = timezone.now() + timedelta(days=10)
        for idx in range(3):
            nxt = (idx + 1) % 3
            ExchangeRequest.objects.create(
                student=self.students[idx],
                current_room=self.rooms[idx],
                desired_room=self.rooms[nxt],
                expires_at=expires,
            )
        with self.captureOnCommitCallbacks(execute=True):
            res = MatchingEngine.run(dry_run=False)
        self.assertEqual(res["proposals_created"], 1)
        return MatchProposal.objects.get(pk=res["proposals"][0]["id"])

    def test_all_participants_must_accept_routes_to_warden_and_keeps_allocations_unchanged(self):
        mail.outbox.clear()
        proposal = self._create_3_party_proposal()
        self.assertEqual(len(mail.outbox), 3)

        accept_url = reverse("exchange-proposal-accept", kwargs={"pk": proposal.id})

        # Non-participant cannot inspect or accept
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(
            self.client.post(accept_url, {}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Participant 0 accepts -> stays PENDING_ACCEPTANCE
        self.client.force_authenticate(user=self.students[0])
        r0 = self.client.post(accept_url, {"remarks": "Looks great"}, format="json")
        self.assertEqual(r0.status_code, status.HTTP_200_OK)
        self.assertEqual(r0.data["status"], MatchProposal.ProposalStatus.PENDING_ACCEPTANCE)
        self.assertEqual(r0.data["accepted_count"], 1)

        # Duplicate acceptance rejected
        dup = self.client.post(accept_url, {}, format="json")
        self.assertEqual(dup.status_code, status.HTTP_400_BAD_REQUEST)

        # Participant 1 accepts -> still PENDING_ACCEPTANCE
        self.client.force_authenticate(user=self.students[1])
        r1 = self.client.post(accept_url, {}, format="json")
        self.assertEqual(r1.status_code, status.HTTP_200_OK)
        self.assertEqual(r1.data["status"], MatchProposal.ProposalStatus.PENDING_ACCEPTANCE)

        # Participant 2 acquires fee hold -> acceptance blocked cleanly until resolved
        standing = StudentStanding.objects.create(
            student=self.students[2],
            fee_cleared=False,
            outstanding_fee_amount=Decimal("500.00"),
        )
        self.client.force_authenticate(user=self.students[2])
        blocked = self.client.post(accept_url, {}, format="json")
        self.assertEqual(blocked.status_code, status.HTTP_400_BAD_REQUEST)
        standing.fee_cleared = True
        standing.outstanding_fee_amount = Decimal("0.00")
        standing.save()

        # Final participant accepts -> transitions to PENDING_WARDEN_APPROVAL + notifies Warden & students
        mail.outbox.clear()
        with self.captureOnCommitCallbacks(execute=True):
            r2 = self.client.post(accept_url, {}, format="json")
        self.assertEqual(r2.status_code, status.HTTP_200_OK)
        self.assertEqual(r2.data["status"], MatchProposal.ProposalStatus.PENDING_WARDEN_APPROVAL)
        self.assertIsNotNone(r2.data["all_accepted_at"])
        self.assertEqual(r2.data["accepted_count"], 3)

        # All requests now PENDING_APPROVAL, and room allocations have NOT moved yet
        for idx in range(3):
            alloc = RoomAllocation.objects.get(
                student=self.students[idx], status=RoomAllocation.AllocationStatus.ACTIVE
            )
            self.assertEqual(alloc.room_id, self.rooms[idx].id)
            req = ExchangeRequest.objects.get(student=self.students[idx])
            self.assertEqual(req.status, ExchangeRequest.RequestStatus.PENDING_APPROVAL)

        # Warden received notification & email + 3 students received email
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.warden_bh5,
                category=Notification.Category.EXCHANGE_APPROVAL,
            ).exists()
        )
        self.assertEqual(len(mail.outbox), 4)

    def test_cross_hostel_acceptance_routes_to_chief_warden(self):
        from exchanges.services.matcher import MatchingEngine

        expires = timezone.now() + timedelta(days=10)
        ExchangeRequest.objects.create(
            student=self.students[0],
            current_room=self.rooms[0],
            desired_room=self.room_bh4,
            allow_cross_hostel=True,
            expires_at=expires,
        )
        ExchangeRequest.objects.create(
            student=self.student_bh4,
            current_room=self.room_bh4,
            desired_room=self.rooms[0],
            allow_cross_hostel=True,
            expires_at=expires,
        )
        res = MatchingEngine.run(dry_run=False)
        proposal = MatchProposal.objects.get(pk=res["proposals"][0]["id"])
        self.assertTrue(proposal.is_cross_hostel)
        accept_url = reverse("exchange-proposal-accept", kwargs={"pk": proposal.id})

        self.client.force_authenticate(user=self.students[0])
        self.assertEqual(self.client.post(accept_url, {}, format="json").status_code, 200)
        self.client.force_authenticate(user=self.student_bh4)
        with self.captureOnCommitCallbacks(execute=True):
            final = self.client.post(accept_url, {}, format="json")
        self.assertEqual(final.status_code, 200)
        self.assertEqual(
            final.data["status"], MatchProposal.ProposalStatus.PENDING_CHIEF_WARDEN_APPROVAL
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.chief,
                category=Notification.Category.EXCHANGE_APPROVAL,
            ).exists()
        )

    def test_single_decline_cancels_entire_proposal_and_restores_open_requests(self):
        from exchanges.services.matcher import MatchingEngine

        proposal = self._create_3_party_proposal()
        accept_url = reverse("exchange-proposal-accept", kwargs={"pk": proposal.id})
        decline_url = reverse("exchange-proposal-decline", kwargs={"pk": proposal.id})

        self.client.force_authenticate(user=self.students[0])
        self.assertEqual(self.client.post(accept_url, {}, format="json").status_code, 200)

        mail.outbox.clear()
        self.client.force_authenticate(user=self.students[1])
        with self.captureOnCommitCallbacks(execute=True):
            dec = self.client.post(
                decline_url, {"remarks": "Prefer a different floor"}, format="json"
            )
        self.assertEqual(dec.status_code, status.HTTP_200_OK)
        self.assertEqual(dec.data["status"], MatchProposal.ProposalStatus.CANCELLED)

        # All 3 requests return to OPEN and peers receive notifications & emails
        self.assertEqual(
            ExchangeRequest.objects.filter(status=ExchangeRequest.RequestStatus.OPEN).count(), 3
        )
        self.assertEqual(len(mail.outbox), 2)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.students[0], title__icontains="Cancelled"
            ).exists()
        )

        # Subsequent matching does not spam the exact same cancelled cycle
        rerun = MatchingEngine.run(dry_run=False)
        self.assertEqual(rerun["proposals_created"], 0)

    def test_expired_proposal_cannot_be_accepted_and_restores_requests(self):
        proposal = self._create_3_party_proposal()
        MatchProposal.objects.filter(pk=proposal.pk).update(
            expires_at=timezone.now() - timedelta(minutes=1)
        )

        accept_url = reverse("exchange-proposal-accept", kwargs={"pk": proposal.id})
        self.client.force_authenticate(user=self.students[0])
        with self.captureOnCommitCallbacks(execute=True):
            res = self.client.post(accept_url, {}, format="json")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

        proposal.refresh_from_db()
        self.assertEqual(proposal.status, MatchProposal.ProposalStatus.EXPIRED)
        self.assertEqual(
            ExchangeRequest.objects.filter(status=ExchangeRequest.RequestStatus.OPEN).count(), 3
        )


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class ApprovalWorkflowTests(APITestCase):
    def setUp(self):
        self.policy = PolicyConfig.get_active()
        self.bh5 = Hostel.objects.create(name="Boys Hostel 5", code="BH-5", gender_policy="BOYS")
        self.bh4 = Hostel.objects.create(name="Boys Hostel 4", code="BH-4", gender_policy="BOYS")
        self.b5 = Block.objects.create(hostel=self.bh5, name="Block B", code="B")
        self.b4 = Block.objects.create(hostel=self.bh4, name="Block A", code="A")

        self.warden_bh5 = User.objects.create_user(
            email="warden.bh5.apv@lpu.co.in",
            password="Password@123",
            first_name="Warden",
            last_name="BH5",
            reg_no="W801",
            role="WARDEN",
            hostel="BH-5",
        )
        self.warden_bh4 = User.objects.create_user(
            email="warden.bh4.apv@lpu.co.in",
            password="Password@123",
            first_name="Warden",
            last_name="BH4",
            reg_no="W802",
            role="WARDEN",
            hostel="BH-4",
        )
        self.chief = User.objects.create_user(
            email="chief.apv@lpu.co.in",
            password="Password@123",
            first_name="Chief",
            last_name="Warden",
            reg_no="CW801",
            role="CHIEF_WARDEN",
        )
        self.admin = User.objects.create_user(
            email="admin.apv@lpu.co.in",
            password="Password@123",
            first_name="Hostel",
            last_name="Admin",
            reg_no="HA801",
            role="HOSTEL_ADMIN",
        )

        self.rooms_bh5 = []
        self.students_bh5 = []
        for idx in range(3):
            room = Room.objects.create(block=self.b5, room_number=f"B-90{idx}", floor=9, capacity=2)
            student = User.objects.create_user(
                email=f"apv{idx}@lpu.in",
                password="Password@123",
                first_name=f"Apv{idx}",
                last_name="Student",
                reg_no=f"126000{idx}",
                role="STUDENT",
                hostel="BH-5",
                room=room.room_number,
            )
            RoomAllocation.objects.create(student=student, room=room)
            self.rooms_bh5.append(room)
            self.students_bh5.append(student)

        self.room_bh4 = Room.objects.create(block=self.b4, room_number="A-901", floor=9, capacity=2)
        self.student_bh4 = User.objects.create_user(
            email="apvbh4@lpu.in",
            password="Password@123",
            first_name="ApvBH4",
            reg_no="1260099",
            role="STUDENT",
            hostel="BH-4",
            room="A-901",
        )
        RoomAllocation.objects.create(student=self.student_bh4, room=self.room_bh4)

    def _ready_same_hostel_proposal(self, pair_indices=(0, 1)):
        from exchanges.services.matcher import MatchingEngine
        from exchanges.services.proposals import ProposalWorkflowService

        expires = timezone.now() + timedelta(days=10)
        i, j = pair_indices
        ExchangeRequest.objects.create(
            student=self.students_bh5[i],
            current_room=self.rooms_bh5[i],
            desired_room=self.rooms_bh5[j],
            expires_at=expires,
        )
        ExchangeRequest.objects.create(
            student=self.students_bh5[j],
            current_room=self.rooms_bh5[j],
            desired_room=self.rooms_bh5[i],
            expires_at=expires,
        )
        res = MatchingEngine.run(dry_run=False)
        proposal = MatchProposal.objects.get(pk=res["proposals"][0]["id"])
        ProposalWorkflowService.respond(proposal_id=proposal.id, student=self.students_bh5[i], accept=True)
        ProposalWorkflowService.respond(proposal_id=proposal.id, student=self.students_bh5[j], accept=True)
        proposal.refresh_from_db()
        return proposal

    def test_same_hostel_warden_authority_boundaries_and_remarks_required(self):
        from exchanges.models import ApprovalRecord

        proposal = self._ready_same_hostel_proposal((0, 1))
        self.assertEqual(proposal.status, MatchProposal.ProposalStatus.PENDING_WARDEN_APPROVAL)
        approve_url = reverse("exchange-proposal-approve", kwargs={"pk": proposal.id})

        # Non-empty remarks mandatory
        self.client.force_authenticate(user=self.warden_bh5)
        self.assertEqual(
            self.client.post(approve_url, {"remarks": "   "}, format="json").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Other-hostel Warden, Student, Admin, and premature Chief Warden are blocked at Stage 1
        for unauthorized in (self.warden_bh4, self.students_bh5[0], self.admin, self.chief):
            self.client.force_authenticate(user=unauthorized)
            self.assertEqual(
                self.client.post(approve_url, {"remarks": "Attempt"}, format="json").status_code,
                status.HTTP_403_FORBIDDEN,
            )

        # Assigned BH-5 Warden approves with remarks -> forwards to Chief Warden (allocations stay unchanged)
        mail.outbox.clear()
        self.client.force_authenticate(user=self.warden_bh5)
        with self.captureOnCommitCallbacks(execute=True):
            warden_ok = self.client.post(
                approve_url,
                {"remarks": "Verified student consent and BH-5 room parity."},
                format="json",
            )
        self.assertEqual(warden_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(
            warden_ok.data["status"], MatchProposal.ProposalStatus.PENDING_CHIEF_WARDEN_APPROVAL
        )
        self.assertIsNone(warden_ok.data["approved_at"])
        self.assertEqual(ApprovalRecord.objects.filter(proposal=proposal, decision="APPROVED").count(), 1)
        self.assertEqual(len(mail.outbox), 3)  # Chief Warden + 2 participating students
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.chief,
                category=Notification.Category.EXCHANGE_APPROVAL,
                message__icontains="Warden",
            ).exists()
        )
        # Rooms must NOT move until Chief Warden gives final approval
        self.students_bh5[0].refresh_from_db()
        self.assertEqual(self.students_bh5[0].room, self.rooms_bh5[0].room_number)

        # Chief Warden gives final approval -> atomically swaps rooms + notifies students & BH-5 Warden
        mail.outbox.clear()
        self.client.force_authenticate(user=self.chief)
        with self.captureOnCommitCallbacks(execute=True):
            ok = self.client.post(
                approve_url,
                {"remarks": "Final approval recorded by Chief Warden."},
                format="json",
            )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        self.assertEqual(ok.data["status"], MatchProposal.ProposalStatus.APPROVED)
        self.assertIsNotNone(ok.data["approved_at"])
        self.assertEqual(ApprovalRecord.objects.filter(proposal=proposal, decision="APPROVED").count(), 2)
        self.assertEqual(len(mail.outbox), 3)  # 2 students + BH-5 Warden
        self.assertEqual(
            ExchangeRequest.objects.filter(
                student__in=[self.students_bh5[0], self.students_bh5[1]],
                status=ExchangeRequest.RequestStatus.APPROVED,
            ).count(),
            2,
        )
        # Verify notifications name request code, student name, and Chief Warden name
        s0_notif = (
            Notification.objects.filter(
                recipient=self.students_bh5[0],
                category=Notification.Category.EXCHANGE_APPROVAL,
                title__icontains="Chief Warden",
            )
            .order_by("-id")
            .first()
        )
        self.assertIsNotNone(s0_notif)
        self.assertIn("Chief Warden", s0_notif.message)
        self.assertIn("Apv0 Student", s0_notif.message)
        warden_notif = (
            Notification.objects.filter(
                recipient=self.warden_bh5,
                category=Notification.Category.EXCHANGE_APPROVAL,
                title__icontains="Chief Warden Approved",
            )
            .order_by("-id")
            .first()
        )
        self.assertIsNotNone(warden_notif)
        self.assertIn("Chief Warden", warden_notif.message)
        # Both Chief Warden and BH-5 Warden see BOTH approval records
        approvals_url = reverse("exchange-approval-list")
        for staff in (self.chief, self.warden_bh5):
            self.client.force_authenticate(user=staff)
            res = self.client.get(approvals_url)
            self.assertEqual(len(res.data), 2)

    def test_end_to_end_request_notify_auto_match_and_open_reject(self):
        # 1. Student submits unmatched OPEN request -> BH-5 Warden receives immediate notification & sees request
        s0_req_res = None
        self.client.force_authenticate(user=self.students_bh5[2])
        with self.captureOnCommitCallbacks(execute=True):
            s0_req_res = self.client.post(
                reverse("exchange-request-list-create"),
                {"desired_room": self.rooms_bh5[1].id, "reason": "Need roommate proximity"},
                format="json",
            )
        self.assertEqual(s0_req_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(s0_req_res.data["status"], ExchangeRequest.RequestStatus.OPEN)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.warden_bh5,
                category=Notification.Category.EXCHANGE_MATCH,
                message__icontains=s0_req_res.data["request_code"],
            ).exists()
        )

        # BH-5 Warden rejects open invalid request directly -> student notified; BH-4 Warden forbidden
        reject_open_url = reverse(
            "exchange-request-reject", kwargs={"pk": s0_req_res.data["id"]}
        )
        self.client.force_authenticate(user=self.warden_bh4)
        self.assertEqual(
            self.client.post(reject_open_url, {"remarks": "Wrong hostel"}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.force_authenticate(user=self.warden_bh5)
        with self.captureOnCommitCallbacks(execute=True):
            rej_open = self.client.post(
                reject_open_url,
                {"remarks": "Requested wing under scheduled maintenance."},
                format="json",
            )
        self.assertEqual(rej_open.status_code, status.HTTP_200_OK)
        self.assertEqual(rej_open.data["status"], ExchangeRequest.RequestStatus.REJECTED)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.students_bh5[2],
                category=Notification.Category.EXCHANGE_APPROVAL,
                message__icontains=s0_req_res.data["request_code"],
            ).exists()
        )

        # 2. Mutual API requests auto-match immediately without needing manual MatchingEngine call
        self.client.force_authenticate(user=self.students_bh5[0])
        r_a = self.client.post(
            reverse("exchange-request-list-create"),
            {"desired_room": self.rooms_bh5[1].id, "reason": "Swap A->B"},
            format="json",
        )
        self.assertEqual(r_a.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(r_a.data["active_proposal"])

        self.client.force_authenticate(user=self.students_bh5[1])
        r_b = self.client.post(
            reverse("exchange-request-list-create"),
            {"desired_room": self.rooms_bh5[0].id, "reason": "Swap B->A"},
            format="json",
        )
        self.assertEqual(r_b.status_code, status.HTTP_201_CREATED)
        self.assertEqual(r_b.data["status"], ExchangeRequest.RequestStatus.MATCHED)
        self.assertIsNotNone(r_b.data["active_proposal"])
        prop_id = r_b.data["active_proposal"]["proposal_id"]

        # Both students accept -> Warden -> Chief Warden Reject notifies Student + BH-5 Warden
        accept_url = reverse("exchange-proposal-accept", kwargs={"pk": prop_id})
        self.client.force_authenticate(user=self.students_bh5[0])
        self.client.post(accept_url, {}, format="json")
        self.client.force_authenticate(user=self.students_bh5[1])
        self.client.post(accept_url, {}, format="json")

        self.client.force_authenticate(user=self.warden_bh5)
        self.client.post(
            reverse("exchange-proposal-approve", kwargs={"pk": prop_id}),
            {"remarks": "Warden forwarded"},
            format="json",
        )
        self.client.force_authenticate(user=self.chief)
        cw_rej = self.client.post(
            reverse("exchange-proposal-reject", kwargs={"pk": prop_id}),
            {"remarks": "Block freeze this week"},
            format="json",
        )
        self.assertEqual(cw_rej.status_code, status.HTTP_200_OK)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.warden_bh5,
                category=Notification.Category.EXCHANGE_APPROVAL,
                title__icontains="Chief Warden Rejected",
            ).exists()
        )

    def test_open_vacant_request_warden_approve_forwards_to_chief_warden_and_executes(self):
        vacant_room = Room.objects.create(
            block=self.b5, room_number="B-905", floor=9, capacity=2, room_type=Room.RoomType.DOUBLE
        )
        self.client.force_authenticate(user=self.students_bh5[2])
        req_res = self.client.post(
            reverse("exchange-request-list-create"),
            {"desired_room": vacant_room.id, "reason": "Move into vacant double bed"},
            format="json",
        )
        self.assertEqual(req_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(req_res.data["status"], ExchangeRequest.RequestStatus.OPEN)
        self.assertTrue(req_res.data["desired_room_detail"]["has_vacant_bed"])
        req_id = req_res.data["id"]

        # Chief Warden cannot bypass Warden for Stage-1 approval on open request
        approve_req_url = reverse("exchange-request-approve", kwargs={"pk": req_id})
        self.client.force_authenticate(user=self.chief)
        self.assertEqual(
            self.client.post(
                approve_req_url, {"remarks": "Premature CW"}, format="json"
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Warden approves with remarks -> forwards to Chief Warden & notifies Chief Warden + Student
        self.client.force_authenticate(user=self.warden_bh5)
        with self.captureOnCommitCallbacks(execute=True):
            w_fwd = self.client.post(
                approve_req_url,
                {"remarks": "Bed verified vacant in B-905; recommending transfer."},
                format="json",
            )
        self.assertEqual(w_fwd.status_code, status.HTTP_200_OK)
        self.assertEqual(w_fwd.data["status"], ExchangeRequest.RequestStatus.PENDING_APPROVAL)
        self.assertEqual(w_fwd.data["tracking"]["stage"], "PENDING_CHIEF_WARDEN")
        self.assertEqual(
            w_fwd.data["tracking"]["warden_decision"]["remarks"],
            "Bed verified vacant in B-905; recommending transfer.",
        )
        prop_id = w_fwd.data["active_proposal"]["proposal_id"]
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.chief,
                category=Notification.Category.EXCHANGE_APPROVAL,
                message__icontains=req_res.data["request_code"],
            ).exists()
        )

        # Student hasn't moved yet until Chief Warden gives final approval
        self.students_bh5[2].refresh_from_db()
        self.assertEqual(self.students_bh5[2].room, self.rooms_bh5[2].room_number)

        # Chief Warden gives final approval -> moves student room + notifies Student & Warden + updates tracker
        self.client.force_authenticate(user=self.chief)
        with self.captureOnCommitCallbacks(execute=True):
            cw_ok = self.client.post(
                reverse("exchange-proposal-approve", kwargs={"pk": prop_id}),
                {"remarks": "Chief Warden final approval granted."},
                format="json",
            )
        self.assertEqual(cw_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(cw_ok.data["status"], MatchProposal.ProposalStatus.APPROVED)

        self.students_bh5[2].refresh_from_db()
        self.assertEqual(self.students_bh5[2].room, "B-905")
        self.assertEqual(
            RoomAllocation.objects.get(
                student=self.students_bh5[2], status=RoomAllocation.AllocationStatus.ACTIVE
            ).room_id,
            vacant_room.id,
        )
        self.client.force_authenticate(user=self.students_bh5[2])
        tracked = self.client.get(reverse("exchange-request-detail", kwargs={"pk": req_id}))
        self.assertEqual(tracked.data["tracking"]["stage"], "APPROVED")
        self.assertEqual(
            tracked.data["tracking"]["chief_warden_decision"]["remarks"],
            "Chief Warden final approval granted.",
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.warden_bh5,
                category=Notification.Category.EXCHANGE_APPROVAL,
                message__icontains="Chief Warden",
            ).exists()
        )

    def test_warden_reject_and_escalate_to_chief_warden(self):
        from exchanges.models import ApprovalRecord

        # Test Escalation -> Chief Warden approves
        proposal = self._ready_same_hostel_proposal((0, 1))
        escalate_url = reverse("exchange-proposal-escalate", kwargs={"pk": proposal.id})
        approve_url = reverse("exchange-proposal-approve", kwargs={"pk": proposal.id})

        mail.outbox.clear()
        self.client.force_authenticate(user=self.warden_bh5)
        with self.captureOnCommitCallbacks(execute=True):
            esc = self.client.post(
                escalate_url,
                {"remarks": "Requires Chief Warden medical priority review."},
                format="json",
            )
        self.assertEqual(esc.status_code, status.HTTP_200_OK)
        self.assertEqual(esc.data["status"], MatchProposal.ProposalStatus.PENDING_CHIEF_WARDEN_APPROVAL)
        self.assertTrue(
            Notification.objects.filter(recipient=self.chief, title__icontains="Escalated").exists()
        )
        self.assertEqual(len(mail.outbox), 3)  # Chief Warden + 2 students

        # Warden can no longer decide escalated proposal
        self.assertEqual(
            self.client.post(approve_url, {"remarks": "Changed mind"}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Chief Warden approves escalated proposal
        self.client.force_authenticate(user=self.chief)
        cw_ok = self.client.post(
            approve_url,
            {"remarks": "Medical priority verified by Chief Warden."},
            format="json",
        )
        self.assertEqual(cw_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(cw_ok.data["status"], MatchProposal.ProposalStatus.APPROVED)
        self.assertEqual(ApprovalRecord.objects.filter(proposal=proposal).count(), 2)

        # Test Reject marks proposal & requests REJECTED
        RoomAllocation.objects.filter(student=self.students_bh5[0], status="ACTIVE").update(room=self.rooms_bh5[0])
        rej_room = Room.objects.create(block=self.b5, room_number="B-904", floor=9, capacity=2)
        rej_student = User.objects.create_user(
            email="apv_rej@lpu.in",
            password="Password@123",
            first_name="RejStudent",
            reg_no="1260098",
            role="STUDENT",
            hostel="BH-5",
            room="B-904",
        )
        RoomAllocation.objects.create(student=rej_student, room=rej_room)
        from exchanges.services.matcher import MatchingEngine
        from exchanges.services.proposals import ProposalWorkflowService

        expires = timezone.now() + timedelta(days=10)
        ExchangeRequest.objects.create(
            student=self.students_bh5[2], current_room=self.rooms_bh5[2], desired_room=rej_room, expires_at=expires
        )
        ExchangeRequest.objects.create(
            student=rej_student, current_room=rej_room, desired_room=self.rooms_bh5[2], expires_at=expires
        )
        mres = MatchingEngine.run(dry_run=False)
        rej_prop = MatchProposal.objects.get(pk=mres["proposals"][0]["id"])
        ProposalWorkflowService.respond(proposal_id=rej_prop.id, student=self.students_bh5[2], accept=True)
        ProposalWorkflowService.respond(proposal_id=rej_prop.id, student=rej_student, accept=True)

        self.client.force_authenticate(user=self.warden_bh5)
        rej_res = self.client.post(
            reverse("exchange-proposal-reject", kwargs={"pk": rej_prop.id}),
            {"remarks": "Room maintenance scheduled next week."},
            format="json",
        )
        self.assertEqual(rej_res.status_code, status.HTTP_200_OK)
        self.assertEqual(rej_res.data["status"], MatchProposal.ProposalStatus.REJECTED)
        self.assertEqual(
            ExchangeRequest.objects.filter(student=rej_student).first().status,
            ExchangeRequest.RequestStatus.REJECTED,
        )

    def test_cross_hostel_chief_warden_queue_and_approval_history_scoping(self):
        from exchanges.services.matcher import MatchingEngine
        from exchanges.services.proposals import ProposalWorkflowService

        expires = timezone.now() + timedelta(days=10)
        ExchangeRequest.objects.create(
            student=self.students_bh5[0],
            current_room=self.rooms_bh5[0],
            desired_room=self.room_bh4,
            allow_cross_hostel=True,
            expires_at=expires,
        )
        ExchangeRequest.objects.create(
            student=self.student_bh4,
            current_room=self.room_bh4,
            desired_room=self.rooms_bh5[0],
            allow_cross_hostel=True,
            expires_at=expires,
        )
        res = MatchingEngine.run(dry_run=False)
        proposal = MatchProposal.objects.get(pk=res["proposals"][0]["id"])
        ProposalWorkflowService.respond(proposal_id=proposal.id, student=self.students_bh5[0], accept=True)
        ProposalWorkflowService.respond(proposal_id=proposal.id, student=self.student_bh4, accept=True)

        approve_url = reverse("exchange-proposal-approve", kwargs={"pk": proposal.id})
        for w in (self.warden_bh5, self.warden_bh4):
            self.client.force_authenticate(user=w)
            self.assertEqual(
                self.client.post(approve_url, {"remarks": "Not permitted"}, format="json").status_code,
                status.HTTP_403_FORBIDDEN,
            )

        self.client.force_authenticate(user=self.chief)
        ok = self.client.post(
            approve_url,
            {"remarks": "Cross-hostel Boys-to-Boys swap approved."},
            format="json",
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        self.assertEqual(ok.data["status"], MatchProposal.ProposalStatus.APPROVED)

        # Approval history endpoint scoping
        approvals_url = reverse("exchange-approval-list")
        self.client.force_authenticate(user=self.students_bh5[0])
        self.assertEqual(self.client.get(approvals_url).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.chief)
        self.assertEqual(len(self.client.get(approvals_url).data), 1)


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class AtomicTransferExecutionTests(APITestCase):
    def setUp(self):
        self.policy = PolicyConfig.get_active()
        self.bh5 = Hostel.objects.create(name="Boys Hostel 5", code="BH-5", gender_policy="BOYS")
        self.bh4 = Hostel.objects.create(name="Boys Hostel 4", code="BH-4", gender_policy="BOYS")
        self.b5 = Block.objects.create(hostel=self.bh5, name="Block B", code="B")
        self.b4 = Block.objects.create(hostel=self.bh4, name="Block A", code="A")

        self.warden_bh5 = User.objects.create_user(
            email="warden.bh5.trf@lpu.co.in",
            password="Password@123",
            first_name="Warden",
            last_name="Five",
            reg_no="W901",
            role="WARDEN",
            hostel="BH-5",
        )
        self.warden_bh4 = User.objects.create_user(
            email="warden.bh4.trf@lpu.co.in",
            password="Password@123",
            first_name="Warden",
            last_name="Four",
            reg_no="W902",
            role="WARDEN",
            hostel="BH-4",
        )
        self.chief = User.objects.create_user(
            email="chief.trf@lpu.co.in",
            password="Password@123",
            first_name="Chief",
            last_name="Warden",
            reg_no="CW901",
            role="CHIEF_WARDEN",
        )

        self.rooms = []
        self.students = []
        for idx in range(5):
            room = Room.objects.create(block=self.b5, room_number=f"B-100{idx}", floor=1, capacity=2)
            student = User.objects.create_user(
                email=f"trf{idx}@lpu.in",
                password="Password@123",
                first_name=f"Trf{idx}",
                last_name="Student",
                reg_no=f"127000{idx}",
                role="STUDENT",
                hostel="BH-5",
                room=room.room_number,
            )
            RoomAllocation.objects.create(student=student, room=room)
            self.rooms.append(room)
            self.students.append(student)

    def _build_ready_5_party_cycle(self):
        from exchanges.services.matcher import MatchingEngine
        from exchanges.services.proposals import ProposalWorkflowService

        expires = timezone.now() + timedelta(days=10)
        for idx in range(5):
            nxt = (idx + 1) % 5
            ExchangeRequest.objects.create(
                student=self.students[idx],
                current_room=self.rooms[idx],
                desired_room=self.rooms[nxt],
                expires_at=expires,
            )
        res = MatchingEngine.run(dry_run=False)
        proposal = MatchProposal.objects.get(pk=res["proposals"][0]["id"])
        for idx in range(5):
            ProposalWorkflowService.respond(
                proposal_id=proposal.id,
                student=self.students[idx],
                accept=True,
            )
        proposal.refresh_from_db()
        return proposal

    def test_5_party_cycle_atomic_execution_transfer_records_and_cooling_off(self):
        from exchanges.models import AuditLog

        proposal = self._build_ready_5_party_cycle()
        self.assertEqual(proposal.status, MatchProposal.ProposalStatus.PENDING_WARDEN_APPROVAL)
        approve_url = reverse("exchange-proposal-approve", kwargs={"pk": proposal.id})

        self.client.force_authenticate(user=self.warden_bh5)
        with self.captureOnCommitCallbacks(execute=True):
            w_res = self.client.post(
                approve_url,
                {"remarks": "Warden verified 5-party consent."},
                format="json",
            )
        self.assertEqual(w_res.status_code, status.HTTP_200_OK)
        self.assertEqual(w_res.data["status"], MatchProposal.ProposalStatus.PENDING_CHIEF_WARDEN_APPROVAL)

        self.client.force_authenticate(user=self.chief)
        with self.captureOnCommitCallbacks(execute=True):
            res = self.client.post(
                approve_url,
                {"remarks": "Executed full 5-party cycle cleanly."},
                format="json",
            )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["status"], MatchProposal.ProposalStatus.APPROVED)
        self.assertIsNotNone(res.data["executed_at"])

        # All 5 students rotated into (idx + 1) % 5 rooms, old allocations marked COMPLETED
        for idx in range(5):
            nxt = (idx + 1) % 5
            student = self.students[idx]
            student.refresh_from_db()
            self.assertEqual(student.room, self.rooms[nxt].room_number)
            self.assertEqual(student.hostel, "BH-5")
            active_alloc = RoomAllocation.objects.get(
                student=student, status=RoomAllocation.AllocationStatus.ACTIVE
            )
            self.assertEqual(active_alloc.room_id, self.rooms[nxt].id)
            completed_count = RoomAllocation.objects.filter(
                student=student,
                room=self.rooms[idx],
                status=RoomAllocation.AllocationStatus.COMPLETED,
            ).count()
            self.assertEqual(completed_count, 1)

        self.assertEqual(TransferRecord.objects.filter(proposal=proposal).count(), 5)
        self.assertTrue(AuditLog.objects.filter(action="TRANSFER_EXECUTED").exists())
        self.assertEqual(
            Notification.objects.filter(category=Notification.Category.EXCHANGE_TRANSFER).count(), 5
        )

        # Cooling-off period immediately blocks swapped student from creating another request
        self.client.force_authenticate(user=self.students[0])
        elig = self.client.get(reverse("exchange-eligibility"))
        self.assertFalse(elig.data["eligible"])
        self.assertIn("COOLING_OFF_ACTIVE", [r["code"] for r in elig.data["reasons"]])

        # Transfer endpoint scoping: student sees 1 own transfer, BH-5 warden sees 5, BH-4 warden sees 0, chief sees 5
        transfers_url = reverse("exchange-transfer-list")
        self.assertEqual(len(self.client.get(transfers_url).data), 1)

        self.client.force_authenticate(user=self.warden_bh5)
        self.assertEqual(len(self.client.get(transfers_url).data), 5)

        self.client.force_authenticate(user=self.warden_bh4)
        self.assertEqual(len(self.client.get(transfers_url).data), 0)

        self.client.force_authenticate(user=self.chief)
        self.assertEqual(len(self.client.get(transfers_url).data), 5)

    def test_atomic_rollback_on_mid_execution_failure_preserves_all_allocations(self):
        from unittest.mock import patch
        from exchanges.models import ApprovalRecord
        from exchanges.services.approvals import ApprovalService

        proposal = self._build_ready_5_party_cycle()
        ApprovalService.decide(
            proposal_id=proposal.id,
            approver=self.warden_bh5,
            decision=ApprovalRecord.Decision.APPROVED,
            remarks="Stage 1 Warden sign-off",
        )

        with patch.object(
            TransferRecord.objects,
            "bulk_create",
            side_effect=RuntimeError("Simulated database crash mid-swap"),
        ):
            with self.assertRaises(RuntimeError):
                ApprovalService.decide(
                    proposal_id=proposal.id,
                    approver=self.chief,
                    decision=ApprovalRecord.Decision.APPROVED,
                    remarks="Trigger simulated rollback",
                )

        # Full ACID rollback: Stage 1 record kept, zero Chief Warden / TransferRecords, original allocations untouched
        proposal.refresh_from_db()
        self.assertEqual(
            proposal.status, MatchProposal.ProposalStatus.PENDING_CHIEF_WARDEN_APPROVAL
        )
        self.assertIsNone(proposal.approved_at)
        self.assertIsNone(proposal.executed_at)
        self.assertEqual(ApprovalRecord.objects.filter(proposal=proposal).count(), 1)
        self.assertEqual(TransferRecord.objects.filter(proposal=proposal).count(), 0)
        self.assertEqual(
            RoomAllocation.objects.filter(status=RoomAllocation.AllocationStatus.COMPLETED).count(),
            0,
        )
        for idx in range(5):
            active_alloc = RoomAllocation.objects.get(
                student=self.students[idx], status=RoomAllocation.AllocationStatus.ACTIVE
            )
            self.assertEqual(active_alloc.room_id, self.rooms[idx].id)


from django.test import TransactionTestCase


class TransferConcurrencyTests(TransactionTestCase):
    def test_concurrent_approvals_execute_transfer_once_without_deadlock_or_duplicate_records(self):
        import threading
        from django.db import connections
        from rest_framework.exceptions import ValidationError
        from exchanges.models import ApprovalRecord
        from exchanges.services.approvals import ApprovalService
        from exchanges.services.matcher import MatchingEngine
        from exchanges.services.proposals import ProposalWorkflowService

        PolicyConfig.get_active()
        bh5 = Hostel.objects.create(name="Boys Hostel 5", code="BH-5", gender_policy="BOYS")
        b5 = Block.objects.create(hostel=bh5, name="Block B", code="B")
        r1 = Room.objects.create(block=b5, room_number="B-1101", floor=11, capacity=2)
        r2 = Room.objects.create(block=b5, room_number="B-1102", floor=11, capacity=2)

        warden = User.objects.create_user(
            email="warden.conc@lpu.co.in",
            password="Password@123",
            first_name="Conc",
            last_name="Warden",
            reg_no="W999",
            role="WARDEN",
            hostel="BH-5",
        )
        chief = User.objects.create_user(
            email="chief.conc@lpu.co.in",
            password="Password@123",
            first_name="Conc",
            last_name="Chief",
            reg_no="CW999",
            role="CHIEF_WARDEN",
        )
        s1 = User.objects.create_user(
            email="cs1@lpu.in",
            password="Password@123",
            first_name="C1",
            reg_no="1290001",
            role="STUDENT",
            hostel="BH-5",
            room="B-1101",
        )
        s2 = User.objects.create_user(
            email="cs2@lpu.in",
            password="Password@123",
            first_name="C2",
            reg_no="1290002",
            role="STUDENT",
            hostel="BH-5",
            room="B-1102",
        )
        RoomAllocation.objects.create(student=s1, room=r1)
        RoomAllocation.objects.create(student=s2, room=r2)

        expires = timezone.now() + timedelta(days=10)
        ExchangeRequest.objects.create(student=s1, current_room=r1, desired_room=r2, expires_at=expires)
        ExchangeRequest.objects.create(student=s2, current_room=r2, desired_room=r1, expires_at=expires)
        res = MatchingEngine.run(dry_run=False)
        proposal_id = res["proposals"][0]["id"]
        ProposalWorkflowService.respond(proposal_id=proposal_id, student=s1, accept=True)
        ProposalWorkflowService.respond(proposal_id=proposal_id, student=s2, accept=True)
        ApprovalService.decide(
            proposal_id=proposal_id,
            approver=warden,
            decision=ApprovalRecord.Decision.APPROVED,
            remarks="Stage 1 Warden approve",
        )

        outcomes = []
        barrier = threading.Barrier(2)

        def worker():
            connections.close_all()
            barrier.wait()
            try:
                ApprovalService.decide(
                    proposal_id=proposal_id,
                    approver=chief,
                    decision=ApprovalRecord.Decision.APPROVED,
                    remarks="Concurrent final approve click",
                )
                outcomes.append("OK")
            except ValidationError:
                outcomes.append("ALREADY_DECIDED")
            finally:
                connections.close_all()

        t1 = threading.Thread(target=worker)
        t2 = threading.Thread(target=worker)
        t1.start()
        t2.start()
        t1.join(timeout=15)
        t2.join(timeout=15)

        self.assertEqual(sorted(outcomes), ["ALREADY_DECIDED", "OK"])
        self.assertEqual(ApprovalRecord.objects.filter(proposal_id=proposal_id).count(), 2)
        self.assertEqual(TransferRecord.objects.filter(proposal_id=proposal_id).count(), 2)
        self.assertEqual(
            RoomAllocation.objects.get(student=s1, status=RoomAllocation.AllocationStatus.ACTIVE).room_id,
            r2.id,
        )
        self.assertEqual(
            RoomAllocation.objects.get(student=s2, status=RoomAllocation.AllocationStatus.ACTIVE).room_id,
            r1.id,
        )


class AnalyticsApiTests(APITestCase):

    def setUp(self):
        from exchanges.services.approvals import ApprovalService
        from exchanges.services.matcher import MatchingEngine
        from exchanges.services.proposals import ProposalWorkflowService

        self.policy = PolicyConfig.get_active()
        self.bh5 = Hostel.objects.create(name="Boys Hostel 5", code="BH-5", gender_policy="BOYS")
        self.bh4 = Hostel.objects.create(name="Boys Hostel 4", code="BH-4", gender_policy="BOYS")
        self.b5 = Block.objects.create(hostel=self.bh5, name="Block B", code="B")
        self.b4 = Block.objects.create(hostel=self.bh4, name="Block A", code="A")
        self.r5_1 = Room.objects.create(
            block=self.b5, room_number="B-101", floor=1, capacity=2, room_type=Room.RoomType.DOUBLE
        )
        self.r5_2 = Room.objects.create(
            block=self.b5, room_number="B-102", floor=1, capacity=2, room_type=Room.RoomType.DOUBLE
        )
        self.r4_1 = Room.objects.create(
            block=self.b4, room_number="A-201", floor=2, capacity=2, room_type=Room.RoomType.DOUBLE
        )
        self.r4_2 = Room.objects.create(
            block=self.b4, room_number="A-202", floor=2, capacity=2, room_type=Room.RoomType.DOUBLE
        )

        self.warden_bh5 = User.objects.create_user(
            email="warden.bh5.ana@lpu.co.in",
            password="Password@123",
            first_name="Warden",
            last_name="Five",
            role="WARDEN",
            hostel="BH-5",
        )
        self.chief = User.objects.create_user(
            email="chief.ana@lpu.co.in",
            password="Password@123",
            role="CHIEF_WARDEN",
        )
        self.admin = User.objects.create_user(
            email="admin.ana@lpu.co.in",
            password="Password@123",
            role="HOSTEL_ADMIN",
        )
        self.s1 = User.objects.create_user(
            email="s1.ana@lpu.in", password="Password@123", role="STUDENT", hostel="BH-5", room="B-101"
        )
        self.s2 = User.objects.create_user(
            email="s2.ana@lpu.in", password="Password@123", role="STUDENT", hostel="BH-5", room="B-102"
        )
        self.s3 = User.objects.create_user(
            email="s3.ana@lpu.in", password="Password@123", role="STUDENT", hostel="BH-4", room="A-201"
        )
        RoomAllocation.objects.create(student=self.s1, room=self.r5_1, status=RoomAllocation.AllocationStatus.ACTIVE)
        RoomAllocation.objects.create(student=self.s2, room=self.r5_2, status=RoomAllocation.AllocationStatus.ACTIVE)
        RoomAllocation.objects.create(student=self.s3, room=self.r4_1, status=RoomAllocation.AllocationStatus.ACTIVE)

        expires = timezone.now() + timedelta(days=10)
        # Executed BH-5 direct swap approved by warden_bh5
        ExchangeRequest.objects.create(
            student=self.s1,
            current_room=self.r5_1,
            desired_room=self.r5_2,
            reason="Direct swap BH-5",
            expires_at=expires,
        )
        ExchangeRequest.objects.create(
            student=self.s2,
            current_room=self.r5_2,
            desired_room=self.r5_1,
            reason="Direct swap BH-5",
            expires_at=expires,
        )
        match_res = MatchingEngine.run(dry_run=False)
        proposal_id = match_res["proposals"][0]["id"]
        ProposalWorkflowService.respond(proposal_id=proposal_id, student=self.s1, accept=True)
        ProposalWorkflowService.respond(proposal_id=proposal_id, student=self.s2, accept=True)
        ApprovalService.decide(
            proposal_id=proposal_id,
            approver=self.warden_bh5,
            decision=ApprovalRecord.Decision.APPROVED,
            remarks="Verified BH-5 swap",
        )
        ApprovalService.decide(
            proposal_id=proposal_id,
            approver=self.chief,
            decision=ApprovalRecord.Decision.APPROVED,
            remarks="Final Chief Warden approval",
        )

        # Open request in BH-4 created AFTER matching so it stays OPEN
        ExchangeRequest.objects.create(
            student=self.s3,
            current_room=self.r4_1,
            desired_room=self.r4_2,
            reason="Stay in BH-4",
            expires_at=expires,
            status=ExchangeRequest.RequestStatus.OPEN,
        )
        self.url = reverse("exchange-analytics")

    def test_analytics_permissions_and_scoping(self):
        self.client.force_authenticate(user=self.s1)
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_403_FORBIDDEN)

        # Warden scoped strictly to BH-5 with empty warden_activity
        self.client.force_authenticate(user=self.warden_bh5)
        w_res = self.client.get(self.url)
        self.assertEqual(w_res.status_code, status.HTTP_200_OK)
        self.assertEqual(w_res.data["scope"], "BH-5")
        self.assertEqual(w_res.data["warden_activity"], [])
        self.assertEqual(len(w_res.data["daily_trend"]), 7)
        self.assertEqual(len(w_res.data["hostel_breakdown"]), 1)
        bh5_row = w_res.data["hostel_breakdown"][0]
        self.assertEqual(bh5_row["hostel_code"], "BH-5")
        self.assertEqual(bh5_row["occupied_beds"], 2)
        self.assertEqual(bh5_row["completed_transfers"], 2)
        self.assertEqual(w_res.data["requests_by_status"].get("OPEN", 0), 0)
        self.assertEqual(w_res.data["requests_by_status"].get("APPROVED"), 2)

        # Chief Warden and Hostel Admin get CAMPUS scope + warden_activity
        for user in (self.chief, self.admin):
            self.client.force_authenticate(user=user)
            res = self.client.get(self.url)
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.data["scope"], "CAMPUS")
            self.assertEqual(len(res.data["daily_trend"]), 7)
            self.assertEqual(res.data["requests_by_status"].get("OPEN"), 1)
            self.assertEqual(res.data["requests_by_status"].get("APPROVED"), 2)
            by_code = {row["hostel_code"]: row for row in res.data["hostel_breakdown"]}
            self.assertEqual(set(by_code.keys()), {"BH-4", "BH-5"})
            self.assertEqual(by_code["BH-4"]["open_requests"], 1)
            self.assertEqual(by_code["BH-5"]["completed_transfers"], 2)
            self.assertEqual(len(res.data["warden_activity"]), 1)
            w_act = res.data["warden_activity"][0]
            self.assertEqual(w_act["email"], "warden.bh5.ana@lpu.co.in")
            self.assertEqual(w_act["approved_count"], 1)
            self.assertEqual(w_act["total_decisions"], 1)




