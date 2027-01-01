from rest_framework.permissions import BasePermission
class IsApprover(BasePermission):
    def has_permission(self, request, view): return request.user.role in ("APPROVER","HOST")
class IsHost(BasePermission):
    def has_permission(self, request, view): return request.user.role == "HOST"
