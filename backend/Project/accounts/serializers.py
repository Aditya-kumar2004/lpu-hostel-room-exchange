from rest_framework import serializers
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password


User = get_user_model()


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

        reg_no = (data.get('reg_no') or '').strip()
        if reg_no and User.objects.filter(reg_no__iexact=reg_no).exists():
            raise serializers.ValidationError({
                'regNo': 'An account with this registration number already exists.'
            })

        return data

    def create(self, validated_data):
        validated_data.pop('confirm_password', None)
        validated_data.pop('confirmPassword', None)

        full_name = validated_data.pop('fullName', '').strip()
        mobile = validated_data.pop('mobile', '').strip()

        if full_name and not validated_data.get('first_name'):
            parts = full_name.split(None, 1)
            validated_data['first_name'] = parts[0]
            validated_data['last_name'] = parts[1] if len(parts) > 1 else ''

        if mobile and not validated_data.get('phone_number'):
            validated_data['phone_number'] = mobile

        reg_no = (validated_data.get('reg_no') or '').strip()
        validated_data['reg_no'] = reg_no or None

        if validated_data.get('room'):
            validated_data['room'] = validated_data['room'].strip().upper()

        return User.objects.create_user(**validated_data)


class UserProfileSerializer(serializers.ModelSerializer):

    name = serializers.SerializerMethodField()
    regNo = serializers.CharField(source='reg_no', read_only=True, allow_null=True)
    hostel = serializers.SerializerMethodField()
    room = serializers.SerializerMethodField()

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
            'hostel',
            'room',
            'role',
        ]
        read_only_fields = ['id', 'email', 'role']

    def get_name(self, obj):
        full = f"{obj.first_name} {obj.last_name}".strip()
        return full or obj.email

    def get_hostel(self, obj):
        return obj.hostel or None

    def get_room(self, obj):
        return obj.room or None
