from django.urls import path

from .views import PolicyConfigView, StudentStandingDetailView, StudentStandingListView

urlpatterns = [
    path("policies/config/", PolicyConfigView.as_view(), name="policy-config"),
    path("policies/standings/", StudentStandingListView.as_view(), name="student-standing-list"),
    path(
        "policies/standings/<int:student_id>/",
        StudentStandingDetailView.as_view(),
        name="student-standing-detail",
    ),
]
