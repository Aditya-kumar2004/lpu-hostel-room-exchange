from django.contrib import admin
from .models import PasswordResetOTP, User


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ('email', 'reg_no', 'first_name', 'last_name', 'role', 'hostel', 'room', 'is_active')
    search_fields = ('email', 'reg_no', 'first_name', 'last_name')
    list_filter = ('role', 'is_active')


@admin.register(PasswordResetOTP)
class PasswordResetOTPAdmin(admin.ModelAdmin):
    list_display = ('email', 'otp', 'is_verified', 'is_used', 'created_at')
    search_fields = ('email',)
    list_filter = ('is_verified', 'is_used')
