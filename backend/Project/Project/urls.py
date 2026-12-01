from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/auth/', include('accounts.urls')),
    path("api/", include("hostels.urls")),
    path("api/", include("notifications.urls")),
    path("api/", include("policies.urls")),
    path("api/", include("exchanges.urls")),
]
