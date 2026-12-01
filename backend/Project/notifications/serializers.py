from rest_framework import serializers

from .models import ContactInquiry, Notification


class ContactInquiryCreateSerializer(serializers.ModelSerializer):
    regNo = serializers.CharField(
        source="reg_no",
        required=False,
        allow_blank=True,
        max_length=30,
    )

    class Meta:
        model = ContactInquiry
        fields = ["id", "name", "regNo", "reg_no", "email", "subject", "message", "created_at"]
        read_only_fields = ("id", "created_at")

    def validate_name(self, value):
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("Enter your full name.")
        return cleaned

    def validate_email(self, value):
        return value.strip().lower()

    def validate_subject(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Select or enter a subject.")
        return cleaned

    def validate_message(self, value):
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise serializers.ValidationError("Please write a brief message.")
        return cleaned

    def create(self, validated_data):
        if "reg_no" in validated_data and validated_data["reg_no"] is not None:
            validated_data["reg_no"] = validated_data["reg_no"].strip()
        return super().create(validated_data)


class NotificationSerializer(serializers.ModelSerializer):
    subject = serializers.CharField(source="inquiry.subject", read_only=True, default="")

    class Meta:
        model = Notification
        fields = [
            "id",
            "category",
            "title",
            "message",
            "sender_name",
            "sender_reg_no",
            "sender_email",
            "subject",
            "inquiry_id",
            "is_read",
            "created_at",
        ]
        read_only_fields = fields
