from django.utils import timezone
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed
from .models import ApiSession

class BearerSessionAuthentication(BaseAuthentication):
    def authenticate(self, request):
        value = request.headers.get("Authorization", "")
        if not value:
            return None
        if not value.startswith("Bearer "):
            raise AuthenticationFailed("Unauthorized")
        token = value[7:].strip()
        if not token or any(ch.isspace() for ch in token):
            raise AuthenticationFailed("Unauthorized")
        try:
            session = ApiSession.objects.select_related("user").get(token=token)
        except ApiSession.DoesNotExist:
            raise AuthenticationFailed("Invalid token")
        now = timezone.now()
        if (now - session.last_activity).total_seconds() >= session.timeout_seconds:
            session.delete()
            raise AuthenticationFailed("Session expired")
        if not session.user.is_active:
            session.delete()
            raise AuthenticationFailed("Invalid token")
        session.last_activity = now
        session.save(update_fields=["last_activity"])
        return (session.user, session)
