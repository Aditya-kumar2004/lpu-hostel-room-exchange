from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, Max, Prefetch, Q
from django.db.models.functions import TruncDate
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.emails import run_email_task
from accounts.views import IsChiefOrHostelAdmin
from hostels.models import Block, Hostel, Room, RoomAllocation
from hostels.permissions import _has_role, is_warden_only, warden_can_manage_hostel
from notifications.models import Notification
from .emails import send_request_submitted_warden_email
from .models import (
    ApprovalRecord,
    AuditLog,
    ExchangeRequest,
    MatchProposal,
    ProposalParticipant,
    TransferRecord,
)
from .serializers import (
    ApprovalDecisionInputSerializer,
    ApprovalRecordSerializer,
    AuditLogSerializer,
    EligibilityCheckInputSerializer,
    ExchangeRequestSerializer,
    MatchProposalSerializer,
    ProposalResponseInputSerializer,
    TransferRecordSerializer,
)
from .services.approvals import ApprovalService
from .services.audit import record_audit_log
from .services.eligibility import EligibilityService
from .services.matcher import MatchingEngine, expire_stale_exchanges
from .services.proposals import ProposalWorkflowService

User = get_user_model()


def _base_request_queryset():
    active_part_qs = ProposalParticipant.objects.select_related("proposal").filter(
        proposal__status__in=MatchProposal.ACTIVE_STATUSES
    )
    all_part_qs = (
        ProposalParticipant.objects.select_related("proposal", "to_room__block__hostel")
        .prefetch_related("proposal__approvals__approver", "proposal__participants__student")
        .order_by("-id")
    )
    desired_active_allocs = RoomAllocation.objects.filter(
        status=RoomAllocation.AllocationStatus.ACTIVE
    )
    return (
        ExchangeRequest.objects.select_related(
            "student",
            "current_room__block__hostel",
            "desired_room__block__hostel",
            "preferred_hostel",
            "preferred_block__hostel",
        )
        .prefetch_related(
            Prefetch(
                "proposal_participations",
                queryset=active_part_qs,
                to_attr="_prefetched_active_proposals",
            ),
            Prefetch(
                "proposal_participations",
                queryset=all_part_qs,
                to_attr="_prefetched_all_proposals",
            ),
            Prefetch(
                "desired_room__allocations",
                queryset=desired_active_allocs,
                to_attr="_prefetched_desired_active_allocs",
            ),
        )
        .all()
    )


def _warden_request_scope(user):
    assigned = (user.hostel or "").strip()
    if not assigned:
        return Q(pk__in=[])
    return (
        Q(current_room__block__hostel__code__iexact=assigned)
        | Q(desired_room__block__hostel__code__iexact=assigned)
        | Q(preferred_hostel__code__iexact=assigned)
        | Q(preferred_block__hostel__code__iexact=assigned)
    )


def _notify_wardens_for_request(req):
    """Create in-app notifications (and return email recipients) for relevant hostel Wardens."""
    hostel_codes = {req.current_room.block.hostel.code.upper()}
    if req.desired_room_id:
        hostel_codes.add(req.desired_room.block.hostel.code.upper())
    if req.preferred_hostel_id:
        hostel_codes.add(req.preferred_hostel.code.upper())
    if req.preferred_block_id:
        hostel_codes.add(req.preferred_block.hostel.code.upper())

    query = Q()
    for code in sorted(hostel_codes):
        query |= Q(hostel__iexact=code)
    wardens = list(User.objects.filter(role="WARDEN", is_active=True).filter(query).order_by("id"))
    if not wardens:
        return []

    student_name = f"{req.student.first_name} {req.student.last_name}".strip() or req.student.email
    reg_no = f" ({req.student.reg_no})" if getattr(req.student, "reg_no", "") else ""
    from_desc = f"{req.current_room.block.hostel.code} Room {req.current_room.room_number}"
    if req.desired_room_id:
        to_desc = f"{req.desired_room.block.hostel.code} Room {req.desired_room.room_number}"
    elif req.preferred_block_id:
        to_desc = f"{req.preferred_block.hostel.code} {req.preferred_block.name}"
    elif req.preferred_hostel_id:
        to_desc = f"{req.preferred_hostel.code}"
    else:
        to_desc = "Open Hostel Preference"

    Notification.objects.bulk_create(
        [
            Notification(
                recipient=warden,
                category=Notification.Category.EXCHANGE_MATCH,
                title=f"New Exchange Request ({req.request_code})",
                message=(
                    f"{student_name}{reg_no} submitted exchange request {req.request_code}: "
                    f"{from_desc} -> {to_desc}."
                ),
            )
            for warden in wardens
        ]
    )
    return wardens


class EligibilityCheckView(APIView):
    """Evaluate student eligibility and optional target-preference compliance."""

    permission_classes = [IsAuthenticated]

    def _resolve_target_student(self, request, student_id):
        if student_id is None or student_id == request.user.id:
            return request.user
        if not _has_role(request.user, {"WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN"}):
            raise PermissionDenied("You may only check your own exchange eligibility.")

        target = User.objects.filter(pk=student_id).first()
        if target is None:
            raise NotFound("Student not found.")

        if is_warden_only(request.user):
            alloc = (
                RoomAllocation.objects.select_related("room__block__hostel")
                .filter(student=target, status=RoomAllocation.AllocationStatus.ACTIVE)
                .first()
            )
            target_hostel = alloc.room.block.hostel.code if alloc else target.hostel
            if not warden_can_manage_hostel(request.user, target_hostel):
                raise PermissionDenied("Wardens can only inspect students in their assigned hostel.")
        return target

    def get(self, request):
        raw_student_id = request.query_params.get("student_id")
        student_id = None
        if raw_student_id:
            try:
                student_id = int(raw_student_id)
            except ValueError:
                return Response(
                    {"student_id": ["Must be a valid integer."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        student = self._resolve_target_student(request, student_id)
        report = EligibilityService.evaluate(student=student)
        return Response(report, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = EligibilityCheckInputSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        data = serializer.validated_data
        student = self._resolve_target_student(request, data.get("student_id"))

        desired_room = None
        if data.get("desired_room_id"):
            desired_room = (
                Room.objects.select_related("block__hostel")
                .filter(pk=data["desired_room_id"])
                .first()
            )
            if desired_room is None:
                return Response(
                    {"desired_room_id": ["Selected room does not exist."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        preferred_hostel = None
        if data.get("preferred_hostel_id"):
            preferred_hostel = Hostel.objects.filter(pk=data["preferred_hostel_id"]).first()
            if preferred_hostel is None:
                return Response(
                    {"preferred_hostel_id": ["Selected hostel does not exist."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        preferred_block = None
        if data.get("preferred_block_id"):
            preferred_block = (
                Block.objects.select_related("hostel")
                .filter(pk=data["preferred_block_id"])
                .first()
            )
            if preferred_block is None:
                return Response(
                    {"preferred_block_id": ["Selected block does not exist."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        report = EligibilityService.evaluate(
            student=student,
            desired_room=desired_room,
            preferred_hostel=preferred_hostel,
            preferred_block=preferred_block,
            preferred_room_type=data.get("preferred_room_type") or "",
            allow_cross_hostel=bool(data.get("allow_cross_hostel", False)),
            ignore_request_id=data.get("ignore_request_id"),
        )
        return Response(report, status=status.HTTP_200_OK)


class ExchangeRequestListCreateView(generics.ListCreateAPIView):
    """List role-scoped exchange requests or submit a new eligibility-verified request."""

    serializer_class = ExchangeRequestSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        expire_stale_exchanges()
        user = self.request.user
        qs = _base_request_queryset()

        if user.role == "STUDENT" and not user.is_superuser:
            qs = qs.filter(student=user)
        elif is_warden_only(user):
            qs = qs.filter(_warden_request_scope(user)).distinct()
        elif not _has_role(user, {"CHIEF_WARDEN", "HOSTEL_ADMIN"}):
            return qs.none()

        status_filter = (self.request.query_params.get("status") or "").strip().upper()
        hostel_filter = (self.request.query_params.get("hostel") or "").strip().upper()
        search = (self.request.query_params.get("search") or "").strip()

        if status_filter:
            qs = qs.filter(status=status_filter)
        if hostel_filter:
            qs = qs.filter(current_room__block__hostel__code__iexact=hostel_filter)
        if search:
            qs = qs.filter(
                Q(request_code__icontains=search)
                | Q(student__email__icontains=search)
                | Q(student__reg_no__icontains=search)
                | Q(student__first_name__icontains=search)
                | Q(current_room__room_number__icontains=search)
                | Q(desired_room__room_number__icontains=search)
            )
        return qs

    def create(self, request, *args, **kwargs):
        if request.user.role != "STUDENT":
            return Response(
                {"detail": "Only student accounts can submit room exchange requests."},
                status=status.HTTP_403_FORBIDDEN,
            )

        expire_stale_exchanges()
        with transaction.atomic():
            # Lock the student row to serialize concurrent request creation against active quota.
            User.objects.select_for_update().get(pk=request.user.pk)
            serializer = self.get_serializer(data=request.data)
            serializer.is_valid(raise_exception=True)

            report = serializer._eligibility_report
            policy = serializer._policy
            alloc_info = report["active_allocation"]
            now = timezone.now()

            req = ExchangeRequest.objects.create(
                student=request.user,
                current_allocation_id=alloc_info["id"],
                current_room_id=alloc_info["room_id"],
                desired_room=serializer.validated_data.get("desired_room"),
                preferred_hostel=serializer.validated_data.get("preferred_hostel"),
                preferred_block=serializer.validated_data.get("preferred_block"),
                preferred_room_type=serializer.validated_data.get("preferred_room_type", ""),
                allow_cross_hostel=serializer.validated_data.get("allow_cross_hostel", False),
                reason=serializer.validated_data.get("reason", ""),
                status=ExchangeRequest.RequestStatus.OPEN,
                eligibility_checked_at=now,
                is_eligible_snapshot=True,
                eligibility_notes=[],
                expires_at=now + timedelta(days=policy.request_validity_days),
            )
            record_audit_log(
                actor=request.user,
                action="REQUEST_CREATED",
                entity_type="ExchangeRequest",
                entity_id=req.request_code,
                summary=f"Submitted exchange request {req.request_code} from Room {alloc_info['room_number']}.",
                details={"request_id": req.id, "hostel": alloc_info["hostel_code"]},
            )
            wardens = _notify_wardens_for_request(req)
            if wardens:
                transaction.on_commit(
                    lambda: run_email_task(
                        lambda: [send_request_submitted_warden_email(w, req) for w in wardens]
                    )
                )

        # Immediately scan for mutual or multi-party swap cycles involving the new request.
        MatchingEngine.run(actor=request.user, dry_run=False, focus_request_id=req.id)
        fresh = _base_request_queryset().get(pk=req.pk)
        return Response(
            self.get_serializer(fresh).data,
            status=status.HTTP_201_CREATED,
        )


class ExchangeRequestDetailView(APIView):
    """Retrieve, edit, or delete/withdraw a student's exchange request."""

    permission_classes = [IsAuthenticated]

    def _get_scoped_request(self, request, pk):
        expire_stale_exchanges()
        req = _base_request_queryset().filter(pk=pk).first()
        if req is None:
            raise NotFound("Exchange request not found.")

        user = request.user
        if user.is_superuser or user.role in ("CHIEF_WARDEN", "HOSTEL_ADMIN"):
            return req
        if is_warden_only(user):
            if _base_request_queryset().filter(pk=pk).filter(_warden_request_scope(user)).exists():
                return req
            raise PermissionDenied("Wardens can only access requests involving their assigned hostel.")
        if req.student_id == user.id:
            return req
        raise PermissionDenied("You do not have permission to access this exchange request.")

    def get(self, request, pk):
        req = self._get_scoped_request(request, pk)
        return Response(
            ExchangeRequestSerializer(req, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    def patch(self, request, pk):
        with transaction.atomic():
            req = self._get_scoped_request(request, pk)
            if req.student_id != request.user.id:
                raise PermissionDenied("Only the owning student can edit an exchange request.")
            req = ExchangeRequest.objects.select_for_update().get(pk=req.pk)
            if req.status != ExchangeRequest.RequestStatus.OPEN:
                return Response(
                    {
                        "detail": f"Only OPEN requests can be edited (current status: {req.status})."
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            serializer = ExchangeRequestSerializer(
                req,
                data=request.data,
                partial=True,
                context={"request": request},
            )
            serializer.is_valid(raise_exception=True)
            for field in (
                "desired_room",
                "preferred_hostel",
                "preferred_block",
                "preferred_room_type",
                "allow_cross_hostel",
                "reason",
            ):
                if field in serializer.validated_data:
                    setattr(req, field, serializer.validated_data[field])
            req.eligibility_checked_at = timezone.now()
            req.is_eligible_snapshot = True
            req.eligibility_notes = []
            req.save()

            record_audit_log(
                actor=request.user,
                action="REQUEST_UPDATED",
                entity_type="ExchangeRequest",
                entity_id=req.request_code,
                summary=f"Updated preferences for exchange request {req.request_code}.",
                details={"request_id": req.id},
            )

        MatchingEngine.run(actor=request.user, dry_run=False, focus_request_id=req.id)
        fresh = _base_request_queryset().get(pk=req.pk)
        return Response(
            ExchangeRequestSerializer(fresh, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )

    def delete(self, request, pk):
        return ExchangeRequestWithdrawView().post(request, pk)


class ExchangeRequestWithdrawView(APIView):
    """Withdraw an open exchange request before it enters an active proposal."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        with transaction.atomic():
            req = ExchangeRequest.objects.select_for_update().filter(pk=pk).first()
            if req is None:
                return Response({"detail": "Exchange request not found."}, status=status.HTTP_404_NOT_FOUND)
            if req.student_id != request.user.id and not _has_role(request.user, {"HOSTEL_ADMIN"}):
                return Response(
                    {"detail": "Only the owning student or Hostel Admin can withdraw this request."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            if req.status != ExchangeRequest.RequestStatus.OPEN:
                return Response(
                    {
                        "detail": f"Cannot withdraw request in status {req.status}. Decline any active match proposal first."
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            req.status = ExchangeRequest.RequestStatus.WITHDRAWN
            req.save(update_fields=["status", "updated_at"])
            record_audit_log(
                actor=request.user,
                action="REQUEST_WITHDRAWN",
                entity_type="ExchangeRequest",
                entity_id=req.request_code,
                summary=f"Withdrew exchange request {req.request_code}.",
                details={"request_id": req.id},
            )
            fresh = _base_request_queryset().get(pk=req.pk)
            return Response(
                ExchangeRequestSerializer(fresh, context={"request": request}).data,
                status=status.HTTP_200_OK,
            )


class ExchangeRequestApproveView(APIView):
    """Stage-1 Warden approval of an OPEN request targeting a vacant room -> Chief Warden."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = ApprovalDecisionInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        req = ApprovalService.approve_open_request(
            request_id=pk,
            actor=request.user,
            remarks=serializer.validated_data["remarks"],
        )
        fresh = _base_request_queryset().get(pk=req.pk)
        return Response(
            ExchangeRequestSerializer(fresh, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class ExchangeRequestRejectView(APIView):
    """Reject an unmatched OPEN exchange request from the assigned Warden or Chief Warden queue."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = ApprovalDecisionInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        req = ApprovalService.reject_open_request(
            request_id=pk,
            actor=request.user,
            remarks=serializer.validated_data["remarks"],
        )
        fresh = _base_request_queryset().get(pk=req.pk)
        return Response(
            ExchangeRequestSerializer(fresh, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class ExchangeRequestMatchesView(APIView):
    """Preview direct and multi-party matching cycles containing a given OPEN request."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        req = ExchangeRequestDetailView()._get_scoped_request(request, pk)
        if req.status != ExchangeRequest.RequestStatus.OPEN:
            return Response(
                {
                    "dry_run": True,
                    "cycles_found": 0,
                    "proposals": [],
                    "detail": f"Request is currently {req.status}; preview is only available for OPEN requests.",
                },
                status=status.HTTP_200_OK,
            )
        result = MatchingEngine.run(
            actor=request.user,
            dry_run=True,
            focus_request_id=req.id,
            max_cycles=15,
        )
        return Response(result, status=status.HTTP_200_OK)


class RunMatchingEngineView(APIView):
    """Execute the graph-based 2/3/4/5-party matching engine (dry-run or persist proposals)."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        dry_run = bool(request.data.get("dry_run", False))
        raw_req_id = request.data.get("request_id")
        focus_request_id = None
        if raw_req_id is not None:
            try:
                focus_request_id = int(raw_req_id)
            except (TypeError, ValueError):
                return Response(
                    {"request_id": ["Must be a valid integer."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        user = request.user
        if user.is_superuser or user.role in ("HOSTEL_ADMIN", "CHIEF_WARDEN"):
            result = MatchingEngine.run(
                actor=user,
                dry_run=dry_run,
                focus_request_id=focus_request_id,
            )
            return Response(result, status=status.HTTP_200_OK)

        if is_warden_only(user):
            if not (user.hostel or "").strip():
                return Response(
                    {"detail": "Warden account has no assigned hostel."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            result = MatchingEngine.run(
                actor=user,
                dry_run=dry_run,
                hostel_code=user.hostel,
                focus_request_id=focus_request_id,
            )
            return Response(result, status=status.HTTP_200_OK)

        if user.role == "STUDENT":
            result = MatchingEngine.run(
                actor=user,
                dry_run=dry_run,
                focus_student_id=user.id,
                focus_request_id=focus_request_id,
            )
            return Response(result, status=status.HTTP_200_OK)

        raise PermissionDenied("Your role is not authorized to run matching.")


def _base_proposal_queryset():
    return MatchProposal.objects.prefetch_related(
        "participants__student",
        "participants__exchange_request",
        "participants__from_room__block__hostel",
        "participants__to_room__block__hostel",
        "approvals__approver",
        "approvals__hostel",
    ).all()


class MatchProposalListView(generics.ListAPIView):
    """List role-scoped match proposals and their cycle participants."""

    serializer_class = MatchProposalSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        expire_stale_exchanges()
        user = self.request.user
        qs = _base_proposal_queryset()

        if user.role == "STUDENT" and not user.is_superuser:
            qs = qs.filter(participants__student=user).distinct()
        elif is_warden_only(user):
            assigned = (user.hostel or "").strip()
            if not assigned:
                return qs.none()
            qs = qs.filter(
                Q(participants__from_room__block__hostel__code__iexact=assigned)
                | Q(participants__to_room__block__hostel__code__iexact=assigned)
            ).distinct()
        elif not _has_role(user, {"CHIEF_WARDEN", "HOSTEL_ADMIN"}):
            return qs.none()

        status_filter = (self.request.query_params.get("status") or "").strip().upper()
        type_filter = (self.request.query_params.get("proposal_type") or "").strip().upper()
        cross_param = (self.request.query_params.get("is_cross_hostel") or "").strip().lower()
        if status_filter:
            qs = qs.filter(status=status_filter)
        if type_filter:
            qs = qs.filter(proposal_type=type_filter)
        if cross_param in ("true", "1", "yes"):
            qs = qs.filter(is_cross_hostel=True)
        elif cross_param in ("false", "0", "no"):
            qs = qs.filter(is_cross_hostel=False)
        return qs


class MatchProposalDetailView(APIView):
    """Retrieve a single role-scoped match proposal with full cycle participants."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        expire_stale_exchanges()
        proposal = _base_proposal_queryset().filter(pk=pk).first()
        if proposal is None:
            raise NotFound("Match proposal not found.")

        user = request.user
        if user.is_superuser or user.role in ("CHIEF_WARDEN", "HOSTEL_ADMIN"):
            return Response(MatchProposalSerializer(proposal).data, status=status.HTTP_200_OK)
        if is_warden_only(user):
            touches_hostel = any(
                warden_can_manage_hostel(user, p.from_room.block.hostel.code)
                or warden_can_manage_hostel(user, p.to_room.block.hostel.code)
                for p in proposal.participants.all()
            )
            if not touches_hostel:
                raise PermissionDenied("Wardens can only inspect proposals touching their assigned hostel.")
            return Response(MatchProposalSerializer(proposal).data, status=status.HTTP_200_OK)
        if any(p.student_id == user.id for p in proposal.participants.all()):
            return Response(MatchProposalSerializer(proposal).data, status=status.HTTP_200_OK)
        raise PermissionDenied("You do not have permission to view this proposal.")


class _BaseProposalRespondView(APIView):
    """Shared handler for participant acceptance and decline actions."""

    permission_classes = [IsAuthenticated]
    accept_choice = True

    def post(self, request, pk):
        serializer = ProposalResponseInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        proposal = ProposalWorkflowService.respond(
            proposal_id=pk,
            student=request.user,
            accept=self.accept_choice,
            remarks=serializer.validated_data.get("remarks", ""),
        )
        fresh = _base_proposal_queryset().get(pk=proposal.pk)
        return Response(MatchProposalSerializer(fresh).data, status=status.HTTP_200_OK)


class ProposalAcceptView(_BaseProposalRespondView):
    accept_choice = True


class ProposalDeclineView(_BaseProposalRespondView):
    accept_choice = False


class _BaseProposalDecisionView(APIView):
    """Shared handler for Warden and Chief Warden approve / reject / escalate actions."""

    permission_classes = [IsAuthenticated]
    decision_value = ApprovalRecord.Decision.APPROVED

    def post(self, request, pk):
        serializer = ApprovalDecisionInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        proposal = ApprovalService.decide(
            proposal_id=pk,
            approver=request.user,
            decision=self.decision_value,
            remarks=serializer.validated_data["remarks"],
        )
        fresh = _base_proposal_queryset().get(pk=proposal.pk)
        return Response(MatchProposalSerializer(fresh).data, status=status.HTTP_200_OK)


class ProposalApproveView(_BaseProposalDecisionView):
    decision_value = ApprovalRecord.Decision.APPROVED


class ProposalRejectView(_BaseProposalDecisionView):
    decision_value = ApprovalRecord.Decision.REJECTED


class ProposalEscalateView(_BaseProposalDecisionView):
    decision_value = ApprovalRecord.Decision.ESCALATED


class ApprovalRecordListView(generics.ListAPIView):
    """List approval, rejection, and escalation decisions (scoped by hostel for Wardens)."""

    serializer_class = ApprovalRecordSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        qs = (
            ApprovalRecord.objects.select_related("proposal", "approver", "hostel")
            .prefetch_related(
                "proposal__participants__student",
                "proposal__participants__exchange_request",
            )
            .all()
        )
        if user.is_superuser or _has_role(user, {"CHIEF_WARDEN", "HOSTEL_ADMIN"}):
            return qs
        if is_warden_only(user):
            assigned = (user.hostel or "").strip()
            if not assigned:
                return qs.none()
            return qs.filter(
                Q(hostel__code__iexact=assigned)
                | Q(proposal__participants__from_room__block__hostel__code__iexact=assigned)
                | Q(proposal__participants__to_room__block__hostel__code__iexact=assigned)
            ).distinct()
        raise PermissionDenied("Only hostel staff may inspect official approval logs.")


class TransferRecordListView(generics.ListAPIView):
    """List permanent room transfer records strictly scoped by role and hostel."""

    serializer_class = TransferRecordSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        qs = TransferRecord.objects.select_related(
            "proposal",
            "exchange_request",
            "student",
            "from_room__block__hostel",
            "to_room__block__hostel",
            "approved_by",
        ).all()

        if user.role == "STUDENT" and not user.is_superuser:
            qs = qs.filter(student=user)
        elif is_warden_only(user):
            assigned = (user.hostel or "").strip()
            if not assigned:
                return qs.none()
            qs = qs.filter(
                Q(from_room__block__hostel__code__iexact=assigned)
                | Q(to_room__block__hostel__code__iexact=assigned)
            ).distinct()
        elif not _has_role(user, {"CHIEF_WARDEN", "HOSTEL_ADMIN"}):
            return qs.none()

        hostel_filter = (self.request.query_params.get("hostel") or "").strip().upper()
        proposal_code = (self.request.query_params.get("proposal_code") or "").strip().upper()
        search = (self.request.query_params.get("search") or "").strip()

        if hostel_filter:
            qs = qs.filter(
                Q(from_room__block__hostel__code__iexact=hostel_filter)
                | Q(to_room__block__hostel__code__iexact=hostel_filter)
            )
        if proposal_code:
            qs = qs.filter(proposal__proposal_code__iexact=proposal_code)
        if search:
            qs = qs.filter(
                Q(transfer_code__icontains=search)
                | Q(proposal__proposal_code__icontains=search)
                | Q(student__email__icontains=search)
                | Q(student__reg_no__icontains=search)
                | Q(from_room__room_number__icontains=search)
                | Q(to_room__room_number__icontains=search)
            )
        return qs


class AuditLogListView(generics.ListAPIView):
    """Read-only system audit trail for Hostel Administrators and Chief Wardens."""

    serializer_class = AuditLogSerializer
    permission_classes = [IsChiefOrHostelAdmin]

    def get_queryset(self):
        queryset = AuditLog.objects.select_related("actor").all()
        action = (self.request.query_params.get("action") or "").strip().upper()
        entity_type = (self.request.query_params.get("entity_type") or "").strip()
        search = (self.request.query_params.get("search") or "").strip()

        if action:
            queryset = queryset.filter(action=action)
        if entity_type:
            queryset = queryset.filter(entity_type__iexact=entity_type)
        if search:
            queryset = queryset.filter(
                Q(summary__icontains=search)
                | Q(action__icontains=search)
                | Q(entity_id__icontains=search)
                | Q(actor__email__icontains=search)
            )
        return queryset[:100]


class ExchangeAnalyticsView(APIView):
    """Live PostgreSQL exchange, occupancy, daily trend, and warden activity analytics."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        if not (user.is_superuser or _has_role(user, {"WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN"})):
            raise PermissionDenied("Exchange analytics is restricted to hostel staff.")

        expire_stale_exchanges()
        now = timezone.now()
        warden_mode = is_warden_only(user)
        assigned_hostel = (user.hostel or "").strip().upper() if warden_mode else ""

        req_qs = ExchangeRequest.objects.all()
        prop_qs = MatchProposal.objects.all()
        tr_qs = TransferRecord.objects.all()
        hostels_qs = Hostel.objects.filter(is_active=True).order_by("code")
        rooms_qs = Room.objects.select_related("block__hostel").filter(is_active=True)

        if warden_mode:
            if not assigned_hostel:
                return Response(
                    {
                        "scope": "NONE",
                        "requests_by_status": {},
                        "proposals_by_type": {},
                        "proposals_by_status": {},
                        "daily_trend": [],
                        "hostel_breakdown": [],
                        "warden_activity": [],
                    },
                    status=status.HTTP_200_OK,
                )
            req_qs = req_qs.filter(_warden_request_scope(user)).distinct()
            prop_qs = prop_qs.filter(
                Q(participants__from_room__block__hostel__code__iexact=assigned_hostel)
                | Q(participants__to_room__block__hostel__code__iexact=assigned_hostel)
            ).distinct()
            tr_qs = tr_qs.filter(
                Q(from_room__block__hostel__code__iexact=assigned_hostel)
                | Q(to_room__block__hostel__code__iexact=assigned_hostel)
            ).distinct()
            hostels_qs = hostels_qs.filter(code__iexact=assigned_hostel)
            rooms_qs = rooms_qs.filter(block__hostel__code__iexact=assigned_hostel)

        req_status_counts = {
            row["status"]: row["total"]
            for row in req_qs.values("status").order_by().annotate(total=Count("id"))
        }
        prop_type_counts = {
            row["proposal_type"]: row["total"]
            for row in prop_qs.values("proposal_type").order_by().annotate(total=Count("id"))
        }
        prop_status_counts = {
            row["status"]: row["total"]
            for row in prop_qs.values("status").order_by().annotate(total=Count("id"))
        }

        today = timezone.localdate(now)
        start_date = today - timedelta(days=6)
        req_by_day = {
            row["day"]: row["total"]
            for row in req_qs.filter(created_at__date__gte=start_date)
            .annotate(day=TruncDate("created_at"))
            .values("day")
            .order_by()
            .annotate(total=Count("id"))
        }
        tr_by_day = {
            row["day"]: row["total"]
            for row in tr_qs.filter(transferred_at__date__gte=start_date)
            .annotate(day=TruncDate("transferred_at"))
            .values("day")
            .order_by()
            .annotate(total=Count("id"))
        }
        daily_trend = []
        for offset in range(6, -1, -1):
            d = today - timedelta(days=offset)
            daily_trend.append(
                {
                    "date": d.isoformat(),
                    "label": d.strftime("%d %b"),
                    "requests": req_by_day.get(d, 0),
                    "transfers": tr_by_day.get(d, 0),
                }
            )

        # Per-hostel inventory & exchange metrics
        rooms_annotated = rooms_qs.annotate(
            occ=Count("allocations", filter=Q(allocations__status=RoomAllocation.AllocationStatus.ACTIVE))
        )
        hostel_stats = {
            h.code: {
                "hostel_id": h.id,
                "hostel_code": h.code,
                "hostel_name": h.name,
                "gender_policy": h.gender_policy,
                "total_rooms": 0,
                "total_beds": 0,
                "occupied_beds": 0,
                "vacant_beds": 0,
                "open_requests": 0,
                "completed_transfers": 0,
            }
            for h in hostels_qs
        }
        for rm in rooms_annotated:
            code = rm.block.hostel.code
            if code in hostel_stats:
                entry = hostel_stats[code]
                entry["total_rooms"] += 1
                entry["total_beds"] += rm.capacity
                entry["occupied_beds"] += rm.occ
                entry["vacant_beds"] += max(0, rm.capacity - rm.occ)

        for row in (
            req_qs.filter(status=ExchangeRequest.RequestStatus.OPEN)
            .values("current_room__block__hostel__code")
            .order_by()
            .annotate(total=Count("id"))
        ):
            code = row["current_room__block__hostel__code"]
            if code in hostel_stats:
                hostel_stats[code]["open_requests"] = row["total"]

        for row in (
            tr_qs.values("to_room__block__hostel__code")
            .order_by()
            .annotate(total=Count("id"))
        ):
            code = row["to_room__block__hostel__code"]
            if code in hostel_stats:
                hostel_stats[code]["completed_transfers"] = row["total"]

        warden_activity = []
        if not warden_mode:
            wardens = User.objects.filter(role="WARDEN", is_active=True).order_by("hostel", "email")
            decisions = {
                (row["approver_id"], row["decision"]): (row["total"], row["last_at"])
                for row in ApprovalRecord.objects.values("approver_id", "decision")
                .order_by()
                .annotate(
                    total=Count("id"),
                    last_at=Max("decided_at"),
                )
            }
            for w in wardens:
                app_cnt, app_at = decisions.get((w.id, ApprovalRecord.Decision.APPROVED), (0, None))
                rej_cnt, rej_at = decisions.get((w.id, ApprovalRecord.Decision.REJECTED), (0, None))
                esc_cnt, esc_at = decisions.get((w.id, ApprovalRecord.Decision.ESCALATED), (0, None))
                last_dates = [dt for dt in (app_at, rej_at, esc_at) if dt is not None]
                full_name = f"{w.first_name} {w.last_name}".strip() or w.email
                warden_activity.append(
                    {
                        "id": w.id,
                        "name": full_name,
                        "email": w.email,
                        "hostel": w.hostel or "",
                        "approved_count": app_cnt,
                        "rejected_count": rej_cnt,
                        "escalated_count": esc_cnt,
                        "total_decisions": app_cnt + rej_cnt + esc_cnt,
                        "last_decision_at": max(last_dates).isoformat() if last_dates else None,
                        "last_login": w.last_login.isoformat() if w.last_login else None,
                    }
                )

        return Response(
            {
                "scope": assigned_hostel if warden_mode else "CAMPUS",
                "requests_by_status": req_status_counts,
                "proposals_by_type": prop_type_counts,
                "proposals_by_status": prop_status_counts,
                "daily_trend": daily_trend,
                "hostel_breakdown": list(hostel_stats.values()),
                "warden_activity": warden_activity,
            },
            status=status.HTTP_200_OK,
        )
