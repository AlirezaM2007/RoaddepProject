from django.urls import path
from . import views

urlpatterns = [
    path("auth/signup", views.signup),
    path("auth/login", views.login),
    path("auth/logout", views.logout),
    path("users/me", views.me),
    path("api/password", views.change_password),
    path("api/meta", views.meta),
    path("api/report", views.submit_report),
    path("api/report/with-attachments", views.submit_report_files),
    path("api/report/attachment", views.attachment_download),
    path("api/reports", views.reports),
    path("api/cancel", views.cancel_report),
    path("api/review", views.review_report),
    path("api/users", views.users),
    path("api/users/create", views.create_user),
    path("api/users/update", views.update_user),
    path("api/contracts", views.contracts),
    path("api/contracts/create", views.create_contract),
    path("api/contracts/update", views.update_contract),
    path("api/contracts/delete", views.delete_contract),
    path("api/export", views.export_reports),
]
