from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Prefetch, Q
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from exchanges.services.audit import record_audit_log
from hostels.models import RoomAllocation
from hostels.permissions import is_warden_only
from .models import PolicyConfig, StudentStanding
from .permissions import IsAuthenticatedReadOrHostelAdmin, IsStandingStaffManager
from .serializers import PolicyConfigSerializer, StudentStandingSerializer

User = get_user_model()


class PolicyConfigView(APIView):
    """Read or update campus-wide room exchange governance policy."""

    permission_classes = [IsAuthenticatedReadOrHostelAdmin]

    def get(self, request):
        policy = PolicyConfig.get_active()
        return Response(PolicyConfigSerializer(policy).data, status=status.HTTP_200_OK)

    def patch(self, request):
        return self._update(request, partial=True)

    def put(self, request):
        return self._update(request, partial=False)

    def _update(self, request, *, partial):
        with transaction.atomic():
            policy = PolicyConfig.get_active()
            policy = PolicyConfig.objects.select_for_update().get(pk=policy.pk)
            before = PolicyConfigSerializer(policy).data
            serializer = PolicyConfigSerializer(policy, data=request.data, partial=partial)
            if not serializer.is_valid():
                return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

            updated = serializer.save(updated_by=request.user)
            after = PolicyConfigSerializer(updated).data
            changed_fields = {
                key: {"before": before.get(key), "after": after.get(key)}
                for key in serializer.validated_data.keys()
                if before.get(key) != after.get(key)
            }
            record_audit_log(
                actor=request.user,
                action="POLICY_UPDATED",
                entity_type="PolicyConfig",
                entity_id=updated.pk,
                summary=f"Exchange policy updated ({len(changed_fields)} field(s) modified).",
                details={"changes": changed_fields},
            )
            return Response(after, status=status.HTTP_200_OK)


class StudentStandingListView(APIView):
    """List student fee clearance and disciplinary standing records (scoped for Wardens)."""

    permission_classes = [IsStandingStaffManager]

    def get(self, request):
        active_alloc_qs = RoomAllocation.objects.select_related("room__block__hostel").filter(
            status=RoomAllocation.AllocationStatus.ACTIVE
        )
        students = (
            User.objects.filter(role="STUDENT", is_active=True)
            .select_related("eligibility_standing")
            .prefetch_related(
                Prefetch(
                    "room_allocations",
                    queryset=active_alloc_qs,
                    to_attr="_prefetched_active_allocations",
                )
            )
            .order_by("hostel", "reg_no", "email")
        )

        if is_warden_only(request.user):
            assigned = (request.user.hostel or "").strip()
            if not assigned:
                return Response([], status=status.HTTP_200_OK)
            active_in_assigned = Q(
                room_allocations__status=RoomAllocation.AllocationStatus.ACTIVE,
                room_allocations__room__block__hostel__code__iexact=assigned,
            )
            fallback_assigned = Q(hostel__iexact=assigned) & ~Q(
                room_allocations__status=RoomAllocation.AllocationStatus.ACTIVE
            )
            students = students.filter(active_in_assigned | fallback_assigned).distinct()

        search = (request.query_params.get("search") or "").strip()
        if search:
            students = students.filter(
                Q(email__icontains=search)
                | Q(reg_no__icontains=search)
                | Q(first_name__icontains=search)
                | Q(last_name__icontains=search)
            )

        hold_only = (request.query_params.get("hold_only") or "").strip().lower() in (
            "true",
            "1",
            "yes",
        )

        rows = []
        for student in students:
            try:
                standing = student.eligibility_standing
            except StudentStanding.DoesNotExist:
                standing = StudentStanding(student=student)
            if hold_only and (
                standing.fee_cleared
                and not standing.has_disciplinary_hold
                and not standing.manual_block
            ):
                continue
            rows.append(StudentStandingSerializer(standing).data)

        return Response(rows, status=status.HTTP_200_OK)


class StudentStandingDetailView(APIView):
    """Retrieve or update a single student's fee clearance, disciplinary hold, or manual block."""

    permission_classes = [IsStandingStaffManager]

    def _get_student(self, request, student_id):
        student = User.objects.filter(pk=student_id, role="STUDENT").first()
        if student is None:
            return None
        self.check_object_permissions(request, student)
        return student

    def get(self, request, student_id):
        student = self._get_student(request, student_id)
        if student is None:
            return Response({"detail": "Student not found."}, status=status.HTTP_404_NOT_FOUND)
        standing = StudentStanding.for_student(student)
        return Response(StudentStandingSerializer(standing).data, status=status.HTTP_200_OK)

    def patch(self, request, student_id):
        with transaction.atomic():
            student = self._get_student(request, student_id)
            if student is None:
                return Response({"detail": "Student not found."}, status=status.HTTP_404_NOT_FOUND)
            standing, _ = StudentStanding.objects.select_for_update().get_or_create(student=student)
            serializer = StudentStandingSerializer(standing, data=request.data, partial=True)
            if not serializer.is_valid():
                return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
            updated = serializer.save(updated_by=request.user)
            record_audit_log(
                actor=request.user,
                action="STUDENT_STANDING_UPDATED",
                entity_type="StudentStanding",
                entity_id=student.pk,
                summary=f"Updated eligibility standing for {student.email}.",
                details={
                    "student_email": student.email,
                    "fee_cleared": updated.fee_cleared,
                    "outstanding_fee_amount": str(updated.outstanding_fee_amount),
                    "has_disciplinary_hold": updated.has_disciplinary_hold,
                    "manual_block": updated.manual_block,
                },
            )
            return Response(StudentStandingSerializer(updated).data, status=status.HTTP_200_OK)
