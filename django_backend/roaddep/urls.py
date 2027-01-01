from django.contrib import admin
from django.urls import include, path
from django.conf import settings
from django.conf.urls.static import static
from api import site_views

urlpatterns = [
    path("admin/", admin.site.urls),
    path("", site_views.dashboard, name="site-dashboard"),
    path("login/", site_views.sign_in, name="site-login"),
    path("logout/", site_views.sign_out, name="site-logout"),
    path("reports/", site_views.report_list, name="site-reports"),
    path("reports/new/", site_views.report_create, name="site-report-create"),
    path("reports/<int:report_id>/", site_views.report_detail, name="site-report-detail"),
    path("users/", site_views.users_page, name="site-users"),
    path("contracts/", site_views.contracts_page, name="site-contracts"),
    path("", include("api.urls")),
]
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
