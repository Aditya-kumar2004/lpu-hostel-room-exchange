import threading

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import connections
from django.test import TransactionTestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from .models import Block, Hostel, Room, RoomAllocation


User = get_user_model()


class HostelsApiTests(APITestCase):

    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_user(
            email="admin@lpu.co.in",
            password="Password@123",
            first_name="Ankit",
            last_name="Verma",
            reg_no="HA007",
            role="HOSTEL_ADMIN",
        )
        self.warden = User.objects.create_user(
            email="warden@lpu.co.in",
            password="Password@123",
            first_name="Dr. Meenakshi",
            last_name="Rao",
            reg_no="W1042",
            role="WARDEN",
            hostel="BH-4",
        )
        self.student1 = User.objects.create_user(
            email="student1@lpu.in",
            password="Password@123",
            first_name="Rahul",
            last_name="Sharma",
            reg_no="12215678",
            role="STUDENT",
        )
        self.student2 = User.objects.create_user(
            email="student2@lpu.in",
            password="Password@123",
            first_name="Aman",
            last_name="Gill",
            reg_no="12215679",
            role="STUDENT",
        )

    def test_hostel_permissions_and_filtering(self):
        hostels_url = reverse("hostel-list-create")

        # Public GET works for signup dropdown
        public_get = self.client.get(hostels_url)
        self.assertEqual(public_get.status_code, status.HTTP_200_OK)

        # Student cannot create hostels
        self.client.force_authenticate(user=self.student1)
        forbidden = self.client.post(
            hostels_url,
            {"name": "Boys Hostel 4", "code": "BH-4", "gender_policy": "BOYS"},
            format="json",
        )
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)

        # Hostel Admin creates hostel, block, and room
        self.client.force_authenticate(user=self.admin)
        h_res = self.client.post(
            hostels_url,
            {"name": "Boys Hostel 4", "code": "BH-4", "gender_policy": "BOYS"},
            format="json",
        )
        self.assertEqual(h_res.status_code, status.HTTP_201_CREATED)

        b_res = self.client.post(
            reverse("block-list-create"),
            {"hostel": h_res.data["id"], "name": "Block B", "code": "B"},
            format="json",
        )
        self.assertEqual(b_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(b_res.data["hostel_code"], "BH-4")

        r_res = self.client.post(
            reverse("room-list-create"),
            {
                "block": b_res.data["id"],
                "room_number": "B-214",
                "floor": 2,
                "capacity": 1,
                "room_type": "SINGLE",
            },
            format="json",
        )
        self.assertEqual(r_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(r_res.data["hostel_code"], "BH-4")
        self.assertEqual(r_res.data["occupied_beds"], 0)

        # Filter rooms by hostel_code
        filtered = self.client.get(f"{reverse('room-list-create')}?hostel_code=BH-4")
        self.assertEqual(filtered.status_code, status.HTTP_200_OK)
        self.assertEqual(len(filtered.data), 1)

    def test_allocation_capacity_and_visibility(self):
        hostel = Hostel.objects.create(name="Boys Hostel 4", code="BH-4", gender_policy="BOYS")
        block = Block.objects.create(hostel=hostel, name="Block B", code="B")
        room = Room.objects.create(block=block, room_number="B-214", capacity=1, room_type="SINGLE")

        alloc_url = reverse("allocation-list-create")
        self.client.force_authenticate(user=self.warden)

        # Allocate first student
        a1 = self.client.post(
            alloc_url,
            {"student": self.student1.id, "room": room.id},
            format="json",
        )
        self.assertEqual(a1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(a1.data["student_name"], "Rahul Sharma")
        self.assertEqual(a1.data["hostel_code"], "BH-4")

        # Cannot exceed room capacity
        over_cap = self.client.post(
            alloc_url,
            {"student": self.student2.id, "room": room.id},
            format="json",
        )
        self.assertEqual(over_cap.status_code, status.HTTP_400_BAD_REQUEST)

        # Student2 sees 0 allocations, Student1 sees only 1
        self.client.force_authenticate(user=self.student2)
        s2_list = self.client.get(alloc_url)
        self.assertEqual(len(s2_list.data), 0)

        self.client.force_authenticate(user=self.student1)
        s1_list = self.client.get(alloc_url)
        self.assertEqual(len(s1_list.data), 1)

        # Releasing allocation sets released_at and frees room capacity
        self.client.force_authenticate(user=self.warden)
        patch_res = self.client.patch(
            reverse("allocation-detail", args=[a1.data["id"]]),
            {"status": RoomAllocation.AllocationStatus.COMPLETED},
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(patch_res.data["released_at"])

        a2 = self.client.post(
            alloc_url,
            {"student": self.student2.id, "room": room.id},
            format="json",
        )
        self.assertEqual(a2.status_code, status.HTTP_201_CREATED)

    def test_warden_strictly_isolated_to_assigned_hostel(self):
        bh4 = Hostel.objects.create(name="Boys Hostel 4", code="BH-4", gender_policy="BOYS")
        gh1 = Hostel.objects.create(name="Girls Hostel 1", code="GH-1", gender_policy="GIRLS")
        bh4_block = Block.objects.create(hostel=bh4, name="Block B", code="B")
        gh1_block = Block.objects.create(hostel=gh1, name="Block C", code="C")
        bh4_room = Room.objects.create(
            block=bh4_block, room_number="B-214", capacity=2, room_type="DOUBLE"
        )
        gh1_room = Room.objects.create(
            block=gh1_block, room_number="C-310", capacity=2, room_type="DOUBLE"
        )

        # Admin allocates student2 into GH-1
        gh1_alloc = RoomAllocation.objects.create(student=self.student2, room=gh1_room)

        # BH-4 Warden can only see/manage BH-4 records
        self.client.force_authenticate(user=self.warden)
        self.assertEqual(
            [b["hostel_code"] for b in self.client.get(reverse("block-list-create")).data],
            ["BH-4"],
        )
        self.assertEqual(
            [r["hostel_code"] for r in self.client.get(reverse("room-list-create")).data],
            ["BH-4"],
        )
        self.assertEqual(len(self.client.get(reverse("allocation-list-create")).data), 0)

        # Cross-hostel POST / GET / PATCH rejected
        forbidden_alloc = self.client.post(
            reverse("allocation-list-create"),
            {"student": self.student1.id, "room": gh1_room.id},
            format="json",
        )
        self.assertEqual(forbidden_alloc.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.get(reverse("allocation-detail", args=[gh1_alloc.id])).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.patch(
                reverse("allocation-detail", args=[gh1_alloc.id]),
                {"status": RoomAllocation.AllocationStatus.COMPLETED},
                format="json",
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Own-hostel BH-4 allocation works cleanly
        ok_alloc = self.client.post(
            reverse("allocation-list-create"),
            {"student": self.student1.id, "room": bh4_room.id},
            format="json",
        )
        self.assertEqual(ok_alloc.status_code, status.HTTP_201_CREATED)

        # ?mine=true returns only caller's own allocations (never another student's room for staff)
        self.assertEqual(len(self.client.get(reverse("allocation-list-create")).data), 1)
        self.assertEqual(len(self.client.get(f"{reverse('allocation-list-create')}?mine=true").data), 0)
        self.client.force_authenticate(user=self.student1)
        self.assertEqual(len(self.client.get(f"{reverse('allocation-list-create')}?mine=true").data), 1)
        self.client.force_authenticate(user=self.warden)

        # Unassigned Warden cannot read or allocate any hostel
        unassigned = User.objects.create_user(
            email="warden.none@lpu.co.in",
            password="Password@123",
            role="WARDEN",
            hostel="",
        )
        self.client.force_authenticate(user=unassigned)
        self.assertEqual(len(self.client.get(reverse("room-list-create")).data), 0)
        self.assertEqual(len(self.client.get(reverse("allocation-list-create")).data), 0)


class HostelAllocationConcurrencyTests(TransactionTestCase):

    def setUp(self):
        cache.clear()
        self.warden = User.objects.create_user(
            email="concurrent.warden@lpu.co.in",
            password="Password@123",
            role="WARDEN",
            hostel="BH-4",
        )
        self.student1 = User.objects.create_user(
            email="conc1@lpu.in", password="Password@123", reg_no="C0001", role="STUDENT"
        )
        self.student2 = User.objects.create_user(
            email="conc2@lpu.in", password="Password@123", reg_no="C0002", role="STUDENT"
        )
        hostel = Hostel.objects.create(name="Boys Hostel 4", code="BH-4", gender_policy="BOYS")
        block = Block.objects.create(hostel=hostel, name="Block C", code="C")
        self.room = Room.objects.create(
            block=block, room_number="C-305", capacity=1, room_type="SINGLE"
        )

    def test_concurrent_allocations_cannot_exceed_room_capacity(self):
        alloc_url = reverse("allocation-list-create")
        barrier = threading.Barrier(2)
        results = []
        lock = threading.Lock()

        def try_allocate(student):
            client = APIClient()
            client.force_authenticate(user=self.warden)
            try:
                barrier.wait(timeout=5)
                res = client.post(
                    alloc_url,
                    {"student": student.id, "room": self.room.id},
                    format="json",
                )
                with lock:
                    results.append(res.status_code)
            finally:
                connections.close_all()

        t1 = threading.Thread(target=try_allocate, args=(self.student1,))
        t2 = threading.Thread(target=try_allocate, args=(self.student2,))
        t1.start()
        t2.start()
        t1.join(timeout=10)
        t2.join(timeout=10)

        self.assertEqual(sorted(results), [status.HTTP_201_CREATED, status.HTTP_400_BAD_REQUEST])
        self.assertEqual(
            RoomAllocation.objects.filter(
                room=self.room, status=RoomAllocation.AllocationStatus.ACTIVE
            ).count(),
            1,
        )

