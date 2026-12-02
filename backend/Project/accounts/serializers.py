import re

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers


User = get_user_model()
REG_NO_RE = re.compile(r'^[A-Za-z0-9-]{4,30}$')
PHONE_RE = re.compile(r'^\+?\d{10,13}$')


class RegisterSerializer(serializers.ModelSerializer):

    fullName = serializers.CharField(write_only=True, required=False, allow_blank=True)
    regNo = serializers.CharField(source='reg_no', required=False, allow_blank=True)
    mobile = serializers.CharField(write_only=True, required=False, allow_blank=True)
    role = serializers.ChoiceField(
        choices=User.ROLE_CHOICES,
        required=False,
        default='STUDENT'
    )
    password = serializers.CharField(
        write_only=True,
        validators=[validate_password]
    )
    confirm_password = serializers.CharField(write_only=True, required=False)
    confirmPassword = serializers.CharField(write_only=True, required=False)

    class Meta:
        model = User
        fields = [
            'id',
            'email',
            'fullName',
            'first_name',
            'last_name',
            'regNo',
            'phone_number',
            'mobile',
            'hostel',
            'room',
            'role',
            'password',
            'confirm_password',
            'confirmPassword',
        ]

    def validate(self, data):
        confirm = data.get('confirmPassword') or data.get('confirm_password')
        if not confirm:
            raise serializers.ValidationError({
                'confirmPassword': 'Confirm password is required'
            })
        if data['password'] != confirm:
            raise serializers.ValidationError({
                'password': 'Passwords do not match'
            })

        email = (data.get('email') or '').strip().lower()
        allowed_domains = getattr(settings, 'ALLOWED_EMAIL_DOMAINS', [])
        if allowed_domains:
            domain = email.rsplit('@', 1)[-1] if '@' in email else ''
            if domain not in allowed_domains:
                raise serializers.ValidationError({
                    'email': f"Please use an official email ({', '.join(allowed_domains)})."
                })
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError({
                'email': 'An account with this email already exists.'
            })

        full_name = (data.get('fullName') or '').strip()
        first_name = (data.get('first_name') or '').strip()
        if not full_name and len(first_name) < 2:
            raise serializers.ValidationError({
                'fullName': 'Enter your full name (at least 2 characters).'
            })
        if full_name and len(full_name) < 2:
            raise serializers.ValidationError({
                'fullName': 'Enter your full name (at least 2 characters).'
            })

        reg_no = (data.get('reg_no') or '').strip().upper()
        if not reg_no or not REG_NO_RE.match(reg_no):
            raise serializers.ValidationError({
                'regNo': 'Enter a valid registration number (4-30 alphanumeric characters).'
            })
        if User.objects.filter(reg_no__iexact=reg_no).exists():
            raise serializers.ValidationError({
                'regNo': 'An account with this registration number already exists.'
            })

        phone = (data.get('mobile') or data.get('phone_number') or '').strip().replace(' ', '')
        if not phone or not PHONE_RE.match(phone):
            raise serializers.ValidationError({
                'mobile': 'Enter a valid 10-digit mobile number.'
            })

        hostel = (data.get('hostel') or '').strip().upper()
        room = (data.get('room') or '').strip().upper()
        if not hostel:
            raise serializers.ValidationError({'hostel': 'Select your current hostel.'})
        if not room:
            raise serializers.ValidationError({'room': 'Enter your current room number.'})

        return data

    def _prepare_user_data(self):
        data = dict(self.validated_data)
        data.pop('confirm_password', None)
        data.pop('confirmPassword', None)

        full_name = data.pop('fullName', '').strip()
        mobile = data.pop('mobile', '').strip().replace(' ', '')

        if full_name and not data.get('first_name'):
            parts = full_name.split(None, 1)
            data['first_name'] = parts[0]
            data['last_name'] = parts[1] if len(parts) > 1 else ''

        if mobile and not data.get('phone_number'):
            data['phone_number'] = mobile
        elif data.get('phone_number'):
            data['phone_number'] = data['phone_number'].strip().replace(' ', '')

        data['email'] = data['email'].strip().lower()
        data['reg_no'] = (data.get('reg_no') or '').strip().upper() or None
        data['hostel'] = (data.get('hostel') or '').strip().upper()
        data['room'] = (data.get('room') or '').strip().upper()

        # Public self-registration always creates a Student; admins assign staff roles later.
        data['role'] = 'STUDENT'

        return data

    def to_pending_payload(self):
        data = self._prepare_user_data()
        raw_password = data.pop('password')
        data['password_hash'] = make_password(raw_password)
        return data

    def create(self, validated_data):
        return User.objects.create_user(**self._prepare_user_data())


class UserProfileSerializer(serializers.ModelSerializer):

    name = serializers.SerializerMethodField()
    regNo = serializers.CharField(source='reg_no', read_only=True, allow_null=True)
    hostel = serializers.SerializerMethodField()
    room = serializers.SerializerMethodField()
    mobile = serializers.CharField(source='phone_number', read_only=True)
    notification_preferences = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id',
            'name',
            'email',
            'first_name',
            'last_name',
            'regNo',
            'phone_number',
            'mobile',
            'hostel',
            'room',
            'role',
            'last_login',
            'is_active',
            'notification_preferences',
        ]
        read_only_fields = ['id', 'email', 'role', 'last_login', 'is_active']

    def get_name(self, obj):
        full = f"{obj.first_name} {obj.last_name}".strip()
        return full or obj.email

    def get_hostel(self, obj):
        return obj.hostel or None

    def get_room(self, obj):
        return obj.room or None

    def get_notification_preferences(self, obj):
        return obj.get_notification_preferences()


class UpdateProfileSerializer(serializers.ModelSerializer):

    fullName = serializers.CharField(write_only=True, required=False, allow_blank=False)
    mobile = serializers.CharField(write_only=True, required=False, allow_blank=True)
    regNo = serializers.CharField(write_only=True, required=False, allow_blank=True)
    notification_preferences = serializers.DictField(
        child=serializers.BooleanField(),
        required=False,
    )

    class Meta:
        model = User
        fields = [
            'fullName',
            'first_name',
            'last_name',
            'phone_number',
            'mobile',
            'regNo',
            'notification_preferences',
        ]

    def validate_regNo(self, value):
        cleaned = (value or '').strip().upper()
        if not cleaned:
            return ''
        if self.instance and self.instance.reg_no and cleaned != self.instance.reg_no.upper():
            raise serializers.ValidationError('Registration number is already verified and cannot be changed.')
        qs = User.objects.filter(reg_no__iexact=cleaned)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError('An account with this registration number already exists.')
        return cleaned

    def validate_notification_preferences(self, value):
        allowed = set(User.DEFAULT_NOTIFICATION_PREFERENCES.keys())
        unknown = set(value.keys()) - allowed
        if unknown:
            raise serializers.ValidationError(
                f"Unknown notification preference key(s): {', '.join(sorted(unknown))}."
            )
        return value

    def update(self, instance, validated_data):
        full_name = validated_data.pop('fullName', None)
        mobile = validated_data.pop('mobile', None)
        reg_no = validated_data.pop('regNo', None)
        prefs = validated_data.pop('notification_preferences', None)

        if full_name is not None:
            parts = full_name.strip().split(None, 1)
            instance.first_name = parts[0] if parts else ''
            instance.last_name = parts[1] if len(parts) > 1 else ''
        else:
            if 'first_name' in validated_data:
                instance.first_name = validated_data['first_name'].strip()
            if 'last_name' in validated_data:
                instance.last_name = validated_data['last_name'].strip()

        if mobile is not None:
            instance.phone_number = mobile.strip()
        elif 'phone_number' in validated_data:
            instance.phone_number = validated_data['phone_number'].strip()

        update_fields = ['first_name', 'last_name', 'phone_number']
        if reg_no is not None and not instance.reg_no and reg_no:
            instance.reg_no = reg_no
            update_fields.append('reg_no')
        if prefs is not None:
            merged = instance.get_notification_preferences()
            merged.update(prefs)
            instance.notification_preferences = merged
            update_fields.append('notification_preferences')

        instance.save(update_fields=update_fields)
        return instance


class ChangePasswordSerializer(serializers.Serializer):

    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, validators=[validate_password])
    confirm_password = serializers.CharField(write_only=True)

    def validate(self, data):
        user = self.context['request'].user
        if not user.check_password(data['current_password']):
            raise serializers.ValidationError({'current_password': ['Current password is incorrect.']})
        if data['new_password'] != data['confirm_password']:
            raise serializers.ValidationError({'confirm_password': ['New passwords do not match.']})
        return data


class AdminUserRoleSerializer(serializers.ModelSerializer):

    role = serializers.ChoiceField(choices=User.ROLE_CHOICES)

    class Meta:
        model = User
        fields = ['role', 'hostel', 'room', 'is_active']

    def validate(self, data):
        request = self.context.get('request')
        target = self.instance
        if target and target.is_superuser and not (request and request.user.is_superuser):
            raise serializers.ValidationError(
                'Only a superuser can modify a superuser account.'
            )
        if target and request and target.pk == request.user.pk:
            if 'role' in data and data['role'] != target.role:
                raise serializers.ValidationError({'role': 'You cannot change your own role.'})
            if 'is_active' in data and not data['is_active']:
                raise serializers.ValidationError(
                    {'is_active': 'You cannot deactivate your own account.'}
                )
        return data

    def update(self, instance, validated_data):
        if 'hostel' in validated_data and validated_data['hostel'] is not None:
            validated_data['hostel'] = validated_data['hostel'].strip().upper()
        if 'room' in validated_data and validated_data['room'] is not None:
            validated_data['room'] = validated_data['room'].strip().upper()
        return super().update(instance, validated_data)


class AdminUserCreateSerializer(serializers.ModelSerializer):
    fullName = serializers.CharField(write_only=True, required=False, allow_blank=False)
    mobile = serializers.CharField(write_only=True, required=False, allow_blank=True)
    regNo = serializers.CharField(write_only=True, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, min_length=8, validators=[validate_password])
    role = serializers.ChoiceField(choices=User.ROLE_CHOICES, default="STUDENT")

    class Meta:
        model = User
        fields = [
            'email',
            'fullName',
            'first_name',
            'last_name',
            'reg_no',
            'regNo',
            'phone_number',
            'mobile',
            'role',
            'hostel',
            'room',
            'password',
        ]
        extra_kwargs = {
            'first_name': {'required': False},
            'last_name': {'required': False},
            'reg_no': {'required': False, 'allow_null': True, 'allow_blank': True},
            'phone_number': {'required': False, 'allow_blank': True},
            'hostel': {'required': False, 'allow_blank': True},
            'room': {'required': False, 'allow_blank': True},
        }

    def validate_email(self, value):
        cleaned = value.strip().lower()
        if User.objects.filter(email__iexact=cleaned).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return cleaned

    def validate(self, data):
        reg_no = (data.pop('regNo', None) or data.get('reg_no') or '').strip().upper()
        if reg_no:
            if User.objects.filter(reg_no__iexact=reg_no).exists():
                raise serializers.ValidationError(
                    {'regNo': 'An account with this registration number already exists.'}
                )
            data['reg_no'] = reg_no
        else:
            data['reg_no'] = None

        full_name = data.pop('fullName', None)
        if full_name is not None:
            parts = full_name.strip().split(None, 1)
            data['first_name'] = parts[0] if parts else ''
            data['last_name'] = parts[1] if len(parts) > 1 else ''
        elif not data.get('first_name'):
            raise serializers.ValidationError({'fullName': 'Full name or first name is required.'})

        mobile = data.pop('mobile', None)
        if mobile is not None:
            data['phone_number'] = mobile.strip()

        role = data.get('role', 'STUDENT')
        hostel = (data.get('hostel') or '').strip().upper()
        room = (data.get('room') or '').strip().upper()
        if role == 'WARDEN' and not hostel:
            raise serializers.ValidationError({'hostel': 'Warden accounts must specify an assigned hostel.'})
        data['hostel'] = hostel
        data['room'] = room
        return data

    def create(self, validated_data):
        password = validated_data.pop('password')
        return User.objects.create_user(password=password, **validated_data)


