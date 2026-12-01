import secrets

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db.models import Q

from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .models import PasswordResetOTP
from .serializers import RegisterSerializer, UserProfileSerializer


User = get_user_model()


# 1. USER REGISTRATION API
class RegisterView(APIView):

    permission_classes = [AllowAny]

    def post(self, request):

        serializer = RegisterSerializer(data=request.data)

        if serializer.is_valid():
            user = serializer.save()
            refresh = RefreshToken.for_user(user)

            return Response(
                {
                    "message": "Registration successful",
                    "access": str(refresh.access_token),
                    "refresh": str(refresh),
                    "user": UserProfileSerializer(user).data,
                },
                status=status.HTTP_201_CREATED,
            )

        return Response(
            serializer.errors,
            status=status.HTTP_400_BAD_REQUEST,
        )


# 2. USER LOGIN API
class LoginView(APIView):

    permission_classes = [AllowAny]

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
            return Response(
                {"non_field_errors": ["Invalid credentials for the selected role."]},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        refresh = RefreshToken.for_user(user)

        return Response(
            {
                "message": "Login successful",
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": UserProfileSerializer(user).data,
            },
            status=status.HTTP_200_OK,
        )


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


# 4. USER PROFILE API
class ProfileView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request):

        serializer = UserProfileSerializer(request.user)

        return Response(
            serializer.data,
            status=status.HTTP_200_OK,
        )


# 5. FORGOT PASSWORD - SEND OTP
class PasswordResetRequestView(APIView):

    permission_classes = [AllowAny]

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
            PasswordResetOTP.objects.create(email=user.email, otp=otp)

            send_mail(
                subject="LPU Hostel Exchange - Password Reset OTP",
                message=f"Your 6-digit verification code is: {otp}. It expires in 10 minutes.",
                from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@lpu.co.in"),
                recipient_list=[user.email],
                fail_silently=False,
            )

        return Response(
            {"detail": f"We've sent a 6-digit verification code to {email}."},
            status=status.HTTP_200_OK,
        )


# 6. FORGOT PASSWORD - VERIFY OTP
class PasswordResetVerifyOTPView(APIView):

    permission_classes = [AllowAny]

    def post(self, request):

        email = (request.data.get("email") or "").strip().lower()
        otp = (request.data.get("otp") or "").strip()

        if not email or not otp:
            return Response(
                {"otp": ["Email and 6-digit verification code are required."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        record = (
            PasswordResetOTP.objects.filter(
                email__iexact=email,
                otp=otp,
                is_used=False,
            )
            .order_by("-created_at")
            .first()
        )

        if record is None or record.is_expired():
            return Response(
                {"otp": ["Invalid or expired verification code."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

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

        record = (
            PasswordResetOTP.objects.filter(
                email__iexact=email,
                otp=otp,
                reset_token=reset_token,
                is_verified=True,
                is_used=False,
            )
            .order_by("-created_at")
            .first()
        )

        if record is None or record.is_expired():
            return Response(
                {"detail": "Reset session expired. Please request a new code."},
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
