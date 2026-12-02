from django.contrib import admin
from django.db import DatabaseError, connection
from django.urls import include, path
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView


class HealthCheckView(APIView):
    """Lightweight liveness/readiness endpoint for Render health probes."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = []

    def get(self, request):
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        except DatabaseError:
            return Response(
                {"status": "error", "database": "unavailable"},
                status=503,
            )
        return Response(
            {
                "service": "LPU Hostel Room Exchange API",
                "status": "ok",
                "database": "connected",
            },
            status=200,
        )


urlpatterns = [
    path('', HealthCheckView.as_view(), name='api-root'),
    path('api/health/', HealthCheckView.as_view(), name='api-health'),
    path('admin/', admin.site.urls),
    path('api/auth/', include('accounts.urls')),
    path("api/", include("hostels.urls")),
    path("api/", include("notifications.urls")),
    path("api/", include("policies.urls")),
    path("api/", include("exchanges.urls")),
]
