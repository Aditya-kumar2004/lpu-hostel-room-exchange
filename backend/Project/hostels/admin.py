
from django.contrib import admin
from .models import Hostel, Block, Room, RoomAllocation


@admin.register(Hostel)
class HostelAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "gender_policy", "is_active")
    search_fields = ("name", "code")
    list_filter = ("gender_policy", "is_active")


@admin.register(Block)
class BlockAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "hostel")
    search_fields = ("name", "code")
    list_filter = ("hostel",)


@admin.register(Room)
class RoomAdmin(admin.ModelAdmin):
    list_display = (
        "room_number",
        "block",
        "floor",
        "capacity",
        "room_type",
        "is_active",
    )
    search_fields = ("room_number",)
    list_filter = ("room_type", "is_active", "block")


@admin.register(RoomAllocation)
class RoomAllocationAdmin(admin.ModelAdmin):
    list_display = ("student", "room", "status", "allocated_at")
    search_fields = ("student__email", "room__room_number")
    list_filter = ("status",)
