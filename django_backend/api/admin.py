from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from .models import User, Contract, Report, Attachment, ApiSession

@admin.register(User)
class UserAdmin(BaseUserAdmin):
    ordering = ("username",)
    list_display = ("username", "full_name", "role", "phone", "is_active", "is_staff")
    search_fields = ("username", "full_name", "national_code", "phone")
    fieldsets = (
        (None, {"fields": ("username", "password")}),
        ("اطلاعات کاربر", {"fields": ("full_name", "role", "phone", "national_code", "note", "admin")}),
        ("دسترسی", {"fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions")}),
        ("زمان‌ها", {"fields": ("last_login", "created_at")}),
    )
    readonly_fields = ("created_at", "last_login")
    add_fieldsets = ((None, {"classes": ("wide",), "fields": ("username", "full_name", "password1", "password2", "role", "is_staff", "is_superuser")}),)

@admin.register(Contract)
class ContractAdmin(admin.ModelAdmin):
    list_display = ("number", "title", "supervisor", "contractor", "consultant")
    search_fields = ("number", "title", "contractor", "consultant")

@admin.register(Report)
class ReportAdmin(admin.ModelAdmin):
    list_display = ("id", "date", "contract", "supervisor", "status", "created_at")
    list_filter = ("status",)
    search_fields = ("contract", "supervisor", "date")

@admin.register(Attachment)
class AttachmentAdmin(admin.ModelAdmin):
    list_display = ("id", "report", "original_name", "size", "uploaded_at")

admin.site.register(ApiSession)
