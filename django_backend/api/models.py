import secrets
from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone

class UserManager(BaseUserManager):
    def create_user(self, username, password=None, **extra):
        if not username:
            raise ValueError("Username is required")
        user = self.model(username=username, **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user
    def create_superuser(self, username, password=None, **extra):
        extra.setdefault("role", "HOST")
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        return self.create_user(username, password, **extra)

class User(AbstractBaseUser, PermissionsMixin):
    ROLE_CHOICES = [("SUPERVISOR","Supervisor"),("APPROVER","Approver"),("HOST","Host")]
    username = models.CharField(max_length=32, unique=True)
    full_name = models.CharField(max_length=80)
    role = models.CharField(max_length=16, choices=ROLE_CHOICES, default="SUPERVISOR")
    phone = models.CharField(max_length=32, blank=True)
    national_code = models.CharField(max_length=10, blank=True)
    note = models.CharField(max_length=500, blank=True)
    admin = models.ForeignKey("self", null=True, blank=True, on_delete=models.SET_NULL, related_name="resident_supervisors")
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    objects = UserManager()
    USERNAME_FIELD = "username"
    REQUIRED_FIELDS = ["full_name"]
    def is_host(self): return self.role == "HOST"
    def is_approver(self): return self.role == "APPROVER"
    def is_supervisor(self): return self.role == "SUPERVISOR"

def generate_session_token():
    return secrets.token_hex(32)

class ApiSession(models.Model):
    token = models.CharField(max_length=64, primary_key=True, default=generate_session_token, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="api_sessions")
    last_activity = models.DateTimeField(default=timezone.now)
    timeout_seconds = models.PositiveIntegerField(default=900)

class Contract(models.Model):
    number = models.CharField(max_length=64, unique=True)
    title = models.CharField(max_length=200)
    axes = models.JSONField(default=list)
    contractor = models.CharField(max_length=120, blank=True)
    consultant = models.CharField(max_length=120, blank=True)
    hoza = models.CharField(max_length=120, blank=True)
    supervisor = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="contracts")

class Report(models.Model):
    STATUS_CHOICES = [(x,x.title()) for x in ("PENDING","APPROVED","REJECTED","CANCELLED","SUPERSEDED")]
    date = models.CharField(max_length=10)
    contract = models.CharField(max_length=64)
    supervisor = models.CharField(max_length=80)
    sender = models.ForeignKey(User, on_delete=models.PROTECT, related_name="reports")
    head = models.JSONField(default=dict)
    activities = models.JSONField(default=list)
    raw_text = models.TextField(blank=True)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="PENDING")
    reviewer = models.CharField(max_length=80, blank=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reject_reason = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    class Meta:
        ordering = ["-id"]

class Attachment(models.Model):
    report = models.ForeignKey(Report, on_delete=models.CASCADE, related_name="attachment_items")
    file = models.FileField(upload_to="report_attachments/%Y/%m/")
    original_name = models.CharField(max_length=255)
    mime = models.CharField(max_length=120, default="application/octet-stream")
    size = models.PositiveBigIntegerField(default=0)
    uploaded_at = models.DateTimeField(auto_now_add=True)
    uploader_name = models.CharField(max_length=80, blank=True)
