from django.urls import path

from .views import (
    BlockDetailView,
    BlockListCreateView,
    HostelDetailView,
    HostelListCreateView,
    RoomAllocationDetailView,
    RoomAllocationListCreateView,
    RoomDetailView,
    RoomListCreateView,
)

urlpatterns = [
    path("hostels/", HostelListCreateView.as_view(), name="hostel-list-create"),
    path("hostels/<int:pk>/", HostelDetailView.as_view(), name="hostel-detail"),
    path("blocks/", BlockListCreateView.as_view(), name="block-list-create"),
    path("blocks/<int:pk>/", BlockDetailView.as_view(), name="block-detail"),
    path("rooms/", RoomListCreateView.as_view(), name="room-list-create"),
    path("rooms/<int:pk>/", RoomDetailView.as_view(), name="room-detail"),
    path("allocations/", RoomAllocationListCreateView.as_view(), name="allocation-list-create"),
    path("allocations/<int:pk>/", RoomAllocationDetailView.as_view(), name="allocation-detail"),
]
