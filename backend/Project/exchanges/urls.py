from django.urls import path

from .views import (
    ApprovalRecordListView,
    AuditLogListView,
    EligibilityCheckView,
    ExchangeAnalyticsView,
    ExchangeRequestDetailView,
    ExchangeRequestApproveView,
    ExchangeRequestListCreateView,
    ExchangeRequestMatchesView,
    ExchangeRequestRejectView,
    ExchangeRequestWithdrawView,
    MatchProposalDetailView,
    MatchProposalListView,
    ProposalAcceptView,
    ProposalApproveView,
    ProposalDeclineView,
    ProposalEscalateView,
    ProposalRejectView,
    RunMatchingEngineView,
    TransferRecordListView,
)

urlpatterns = [
    path("exchanges/eligibility/", EligibilityCheckView.as_view(), name="exchange-eligibility"),
    path("exchanges/requests/", ExchangeRequestListCreateView.as_view(), name="exchange-request-list-create"),
    path("exchanges/requests/<int:pk>/", ExchangeRequestDetailView.as_view(), name="exchange-request-detail"),
    path(
        "exchanges/requests/<int:pk>/withdraw/",
        ExchangeRequestWithdrawView.as_view(),
        name="exchange-request-withdraw",
    ),
    path(
        "exchanges/requests/<int:pk>/approve/",
        ExchangeRequestApproveView.as_view(),
        name="exchange-request-approve",
    ),
    path(
        "exchanges/requests/<int:pk>/reject/",
        ExchangeRequestRejectView.as_view(),
        name="exchange-request-reject",
    ),
    path(
        "exchanges/requests/<int:pk>/matches/",
        ExchangeRequestMatchesView.as_view(),
        name="exchange-request-matches",
    ),
    path("exchanges/matching/run/", RunMatchingEngineView.as_view(), name="exchange-matching-run"),
    path("exchanges/proposals/", MatchProposalListView.as_view(), name="exchange-proposal-list"),
    path(
        "exchanges/proposals/<int:pk>/",
        MatchProposalDetailView.as_view(),
        name="exchange-proposal-detail",
    ),
    path(
        "exchanges/proposals/<int:pk>/accept/",
        ProposalAcceptView.as_view(),
        name="exchange-proposal-accept",
    ),
    path(
        "exchanges/proposals/<int:pk>/decline/",
        ProposalDeclineView.as_view(),
        name="exchange-proposal-decline",
    ),
    path(
        "exchanges/proposals/<int:pk>/approve/",
        ProposalApproveView.as_view(),
        name="exchange-proposal-approve",
    ),
    path(
        "exchanges/proposals/<int:pk>/reject/",
        ProposalRejectView.as_view(),
        name="exchange-proposal-reject",
    ),
    path(
        "exchanges/proposals/<int:pk>/escalate/",
        ProposalEscalateView.as_view(),
        name="exchange-proposal-escalate",
    ),
    path("exchanges/approvals/", ApprovalRecordListView.as_view(), name="exchange-approval-list"),
    path("exchanges/transfers/", TransferRecordListView.as_view(), name="exchange-transfer-list"),
    path("exchanges/analytics/", ExchangeAnalyticsView.as_view(), name="exchange-analytics"),
    path("exchanges/audit-logs/", AuditLogListView.as_view(), name="exchange-audit-logs"),
]
