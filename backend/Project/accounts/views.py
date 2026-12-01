import secrets

from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.models import update_last_login
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Q

from rest_framework import generics, status
from rest_framework.permissions import AllowAny, BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .emails import (
    send_password_reset_otp_email,
    send_registration_otp_email,
    send_welcome_email,
)
from .models import PasswordResetOTP, PendingRegistrationOTP
from .serializers import (
    AdminUserCreateSerializer,
    AdminUserRoleSerializer,
    ChangePasswordSerializer,
    RegisterSerializer,
    UpdateProfileSerializer,
    UserProfileSerializer,
)


User = get_user_model()


def _issue_tokens_response(user, message, http_status):
    update_last_login(None, user)
    refresh = RefreshToken.for_user(user)
    return Response(
        {
            "message": message,
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": UserProfileSerializer(user).data,
        },
        status=http_status,
    )


def _verify_latest_otp(model_cls, email, otp):
    """Verify the active OTP row inside a transaction, enforcing retry limits."""
    record = (
        model_cls.objects.select_for_update()
        .filter(email__iexact=email, is_used=False)
        .order_by("-created_at")
        .first()
    )
    if record is None or record.is_expired():
        return None, Response(
            {"otp": ["Invalid or expired verification code."]},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if record.is_locked():
        record.is_used = True
        record.save(update_fields=["is_used"])
        return None, Response(
            {"otp": ["Too many incorrect attempts. Please request a new verification code."]},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    if not secrets.compare_digest(record.otp, otp):
        record.failed_attempts += 1
        fields = ["failed_attempts"]
        if record.is_locked():
            record.is_used = True
            fields.append("is_used")
        record.save(update_fields=fields)

        if record.is_locked():
            return None, Response(
                {"otp": ["Too many incorrect attempts. Please request a new verification code."]},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        remaining = record.MAX_ATTEMPTS - record.failed_attempts
        return None, Response(
            {"otp": [f"Invalid verification code. {remaining} attempt(s) remaining."]},
            status=status.HTTP_400_BAD_REQUEST,
        )

    return record, None


# 1. USER REGISTRATION - STEP 1 (VALIDATE & SEND OTP EMAIL)
class RegisterView(APIView):

    permission_classes = [AllowAny]
    throttle_scope = "otp_send"

    def post(self, request):

        serializer = RegisterSerializer(data=request.data)

        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        pending_payload = serializer.to_pending_payload()
        email = pending_payload["email"]
        full_name = (
            f"{pending_payload.get('first_name', '')} {pending_payload.get('last_name', '')}".strip()
        )
        otp = f"{secrets.randbelow(1000000):06d}"

        PendingRegistrationOTP.objects.filter(email__iexact=email, is_used=False).update(
            is_used=True
        )
        PendingRegistrationOTP.objects.create(
            email=email,
            otp=otp,
            payload=pending_payload,
        )

        send_registration_otp_email(email, full_name, otp)

        return Response(
            {
                "requiresOtp": True,
                "email": email,
                "detail": f"We've sent a 6-digit verification code to {email}.",
            },
            status=status.HTTP_200_OK,
        )


# 1B. USER REGISTRATION - STEP 2 (VERIFY OTP, CREATE USER & SEND WELCOME EMAIL)
class RegisterVerifyOTPView(APIView):

    permission_classes = [AllowAny]
    throttle_scope = "otp_verify"

    def post(self, request):

        email = (request.data.get("email") or "").strip().lower()
        otp = (request.data.get("otp") or "").strip()

        if not email or not otp:
            return Response(
                {"otp": ["Email and 6-digit verification code are required."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            record, err_response = _verify_latest_otp(PendingRegistrationOTP, email, otp)
            if err_response is not None:
                return err_response

            data = dict(record.payload)
            password_hash = data.pop("password_hash")
            reg_no = data.get("reg_no")

            if User.objects.filter(email__iexact=email).exists():
                return Response(
                    {"email": ["An account with this email already exists."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if reg_no and User.objects.filter(reg_no__iexact=reg_no).exists():
                return Response(
                    {"regNo": ["An account with this registration number already exists."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            user = User(**data)
            user.password = password_hash
            user.save()

            _auto_link_vacant_room(user)

            record.is_used = True
            record.save(update_fields=["is_used"])

        send_welcome_email(user)

        return _issue_tokens_response(user, "Registration successful", status.HTTP_201_CREATED)


# 1C. USER REGISTRATION - RESEND OTP
class RegisterResendOTPView(APIView):

    permission_classes = [AllowAny]
    throttle_scope = "otp_send"

    def post(self, request):

        email = (request.data.get("email") or "").strip().lower()

        if not email:
            return Response(
                {"email": ["University email is required."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        previous = (
            PendingRegistrationOTP.objects.filter(email__iexact=email, is_used=False)
            .order_by("-created_at")
            .first()
        )
        if previous is None:
            return Response(
                {"detail": "No pending registration found for this email. Please submit the form again."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        otp = f"{secrets.randbelow(1000000):06d}"
        PendingRegistrationOTP.objects.filter(email__iexact=email, is_used=False).update(
            is_used=True
        )
        PendingRegistrationOTP.objects.create(
            email=email,
            otp=otp,
            payload=previous.payload,
        )

        full_name = (
            f"{previous.payload.get('first_name', '')} {previous.payload.get('last_name', '')}".strip()
        )
        send_registration_otp_email(email, full_name, otp)

        return Response(
            {"detail": f"We've sent a new 6-digit verification code to {email}."},
            status=status.HTTP_200_OK,
        )


# 2. USER LOGIN API
class LoginView(APIView):

    permission_classes = [AllowAny]
    throttle_scope = "login"

    def post(self, request):

        identifier = (request.data.get("identifier") or request.data.get("email") or "").strip()
        password = request.data.get("password") or ""
        role = request.data.get("role")

        if not identifier or not password:
            return Response(
                {"non_field_errors": ["Email or registration number and password are required."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user_obj = User.objects.filter(
            Q(email__iexact=identifier) | Q(reg_no__iexact=identifier)
        ).first()

        if user_obj is not None and not user_obj.is_active:
            return Response(
                {"non_field_errors": ["Your account is inactive."]},
                status=status.HTTP_403_FORBIDDEN,
            )

        user = authenticate(request, username=user_obj.email, password=password) if user_obj else None

        if user is None or (role and user.role != role):
            message = (
                "Invalid credentials for the selected role."
                if role
                else "Invalid email/registration number or password."
            )
            return Response(
                {"non_field_errors": [message]},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        return _issue_tokens_response(user, "Login successful", status.HTTP_200_OK)


# 3. USER LOGOUT API
class LogoutView(APIView):

    permission_classes = [IsAuthenticated]

    def post(self, request):

        refresh_token = request.data.get("refresh")

        if not refresh_token:
            return Response(
                {"error": "Refresh token is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            token = RefreshToken(refresh_token)

            if str(token["user_id"]) != str(request.user.pk):
                return Response(
                    {"error": "Invalid token for this user"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            token.blacklist()

            return Response(
                {"message": "Logout successful"},
                status=status.HTTP_200_OK,
            )

        except TokenError:
            return Response(
                {"error": "Invalid or expired refresh token"},
                status=status.HTTP_400_BAD_REQUEST,
            )


# 4. USER PROFILE API (GET & PATCH)
class ProfileView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request):

        serializer = UserProfileSerializer(request.user)

        return Response(
            serializer.data,
            status=status.HTTP_200_OK,
        )

    def patch(self, request):

        serializer = UpdateProfileSerializer(request.user, data=request.data, partial=True)

        if serializer.is_valid():
            user = serializer.save()
            return Response(UserProfileSerializer(user).data, status=status.HTTP_200_OK)

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


# 4B. CHANGE PASSWORD API (AUTHENTICATED)
class ChangePasswordView(APIView):

    permission_classes = [IsAuthenticated]

    def post(self, request):

        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})

        if serializer.is_valid():
            request.user.set_password(serializer.validated_data["new_password"])
            request.user.save(update_fields=["password"])
            return Response(
                {"detail": "Password changed successfully."},
                status=status.HTTP_200_OK,
            )

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


# 5. FORGOT PASSWORD - SEND OTP
class PasswordResetRequestView(APIView):

    permission_classes = [AllowAny]
    throttle_scope = "otp_send"

    def post(self, request):

        email = (request.data.get("email") or "").strip().lower()

        if not email:
            return Response(
                {"email": ["University email is required."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = User.objects.filter(email__iexact=email).first()

        if user is not None:
            otp = f"{secrets.randbelow(1000000):06d}"
            PasswordResetOTP.objects.filter(email__iexact=user.email, is_used=False).update(
                is_used=True
            )
            PasswordResetOTP.objects.create(email=user.email, otp=otp)
            send_password_reset_otp_email(user.email, otp)

        return Response(
            {"detail": f"We've sent a 6-digit verification code to {email}."},
            status=status.HTTP_200_OK,
        )


# 6. FORGOT PASSWORD - VERIFY OTP
class PasswordResetVerifyOTPView(APIView):

    permission_classes = [AllowAny]
    throttle_scope = "otp_verify"

    def post(self, request):

        email = (request.data.get("email") or "").strip().lower()
        otp = (request.data.get("otp") or "").strip()

        if not email or not otp:
            return Response(
                {"otp": ["Email and 6-digit verification code are required."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            record, err_response = _verify_latest_otp(PasswordResetOTP, email, otp)
            if err_response is not None:
                return err_response

            reset_token = secrets.token_urlsafe(32)
            record.reset_token = reset_token
            record.is_verified = True
            record.save(update_fields=["reset_token", "is_verified"])

        return Response(
            {"verified": True, "resetToken": reset_token},
            status=status.HTTP_200_OK,
        )


# 7. FORGOT PASSWORD - CONFIRM NEW PASSWORD
class PasswordResetConfirmView(APIView):

    permission_classes = [AllowAny]
    throttle_scope = "otp_verify"

    def post(self, request):

        email = (request.data.get("email") or "").strip().lower()
        otp = (request.data.get("otp") or "").strip()
        reset_token = (
            request.data.get("reset_token") or request.data.get("resetToken") or ""
        ).strip()
        new_password = request.data.get("new_password") or request.data.get("newPassword") or ""

        if not email or not otp or not reset_token or not new_password:
            return Response(
                {"detail": "All password reset fields are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            record = (
                PasswordResetOTP.objects.select_for_update()
                .filter(
                    email__iexact=email,
                    is_verified=True,
                    is_used=False,
                )
                .order_by("-created_at")
                .first()
            )

            token_matches = bool(
                record
                and not record.is_expired()
                and not record.is_locked()
                and secrets.compare_digest(record.otp, otp)
                and secrets.compare_digest(record.reset_token, reset_token)
            )
            if not token_matches:
                return Response(
                    {"detail": "Reset session expired or invalid. Please request a new code."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            user = User.objects.filter(email__iexact=email).first()
            if user is None:
                return Response(
                    {"detail": "Account not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

            try:
                validate_password(new_password, user)
            except DjangoValidationError as exc:
                return Response(
                    {"new_password": list(exc.messages)},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            user.set_password(new_password)
            user.save(update_fields=["password"])

            record.is_used = True
            record.save(update_fields=["is_used"])

        return Response(
            {"detail": "Password updated successfully."},
            status=status.HTTP_200_OK,
        )


def _auto_link_vacant_room(user):
    """Link a newly created student account to an active vacant room if hostel/room match."""
    if user.role != "STUDENT" or not user.hostel or not user.room:
        return None
    from hostels.models import Room, RoomAllocation

    matching_room = (
        Room.objects.select_for_update()
        .filter(
            block__hostel__code__iexact=user.hostel.strip(),
            room_number__iexact=user.room.strip(),
            is_active=True,
            block__hostel__is_active=True,
        )
        .first()
    )
    if matching_room is None:
        return None
    occupied = RoomAllocation.objects.filter(
        room=matching_room,
        status=RoomAllocation.AllocationStatus.ACTIVE,
    ).count()
    if occupied < matching_room.capacity:
        return RoomAllocation.objects.create(student=user, room=matching_room)
    return None


def _user_has_any_role(user, allowed_roles):
    return bool(
        user
        and user.is_authenticated
        and (user.is_superuser or getattr(user, "role", None) in allowed_roles)
    )


class IsChiefOrHostelAdmin(BasePermission):
    """Allow Hostel Admins and Chief Wardens to read the portal user directory."""

    def has_permission(self, request, view):
        return _user_has_any_role(request.user, {"HOSTEL_ADMIN", "CHIEF_WARDEN"})


class IsHostelAdminUser(BasePermission):
    """Allow only Hostel Administrators (or superusers) to modify user roles and hostels."""

    def has_permission(self, request, view):
        return _user_has_any_role(request.user, {"HOSTEL_ADMIN"})


# 8. ADMIN & CHIEF WARDEN USER DIRECTORY (AND HOSTEL ADMIN CREATE)
class AdminUserListView(generics.ListCreateAPIView):

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsHostelAdminUser()]
        return [IsChiefOrHostelAdmin()]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return AdminUserCreateSerializer
        return UserProfileSerializer

    def get_queryset(self):
        queryset = User.objects.all().order_by("role", "email")
        role_filter = (self.request.query_params.get("role") or "").strip().upper()
        search = (self.request.query_params.get("search") or "").strip()

        if role_filter:
            queryset = queryset.filter(role=role_filter)
        if search:
            queryset = queryset.filter(
                Q(email__icontains=search)
                | Q(reg_no__icontains=search)
                | Q(first_name__icontains=search)
                | Q(last_name__icontains=search)
                | Q(hostel__icontains=search)
            )
        return queryset

    def create(self, request, *args, **kwargs):
        from exchanges.services.audit import record_audit_log

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            user = serializer.save()
            _auto_link_vacant_room(user)
            record_audit_log(
                actor=request.user,
                action="USER_CREATED",
                entity_type="User",
                entity_id=user.pk,
                summary=f"Created {user.role} account {user.email}.",
                details={"role": user.role, "hostel": user.hostel, "room": user.room},
            )
        return Response(UserProfileSerializer(user).data, status=status.HTTP_201_CREATED)


# 9. HOSTEL ADMIN USER ROLE, HOSTEL & ACTIVE STATUS UPDATE
class AdminUserRoleUpdateView(APIView):

    permission_classes = [IsHostelAdminUser]

    def patch(self, request, pk):
        from exchanges.services.audit import record_audit_log

        target = User.objects.filter(pk=pk).first()
        if target is None:
            return Response(
                {"detail": "User not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = AdminUserRoleSerializer(
            target,
            data=request.data,
            partial=True,
            context={"request": request},
        )
        if serializer.is_valid():
            updated = serializer.save()
            record_audit_log(
                actor=request.user,
                action="USER_UPDATED",
                entity_type="User",
                entity_id=updated.pk,
                summary=f"Updated account {updated.email} ({updated.role}, active={updated.is_active}).",
                details={
                    "role": updated.role,
                    "hostel": updated.hostel,
                    "is_active": updated.is_active,
                },
            )
            return Response(UserProfileSerializer(updated).data, status=status.HTTP_200_OK)

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

