from exchanges.models import AuditLog


def record_audit_log(*, actor=None, action, entity_type, entity_id, summary, details=None):
    """Persist an immutable AuditLog event for administrative and exchange actions."""
    actor_obj = actor if getattr(actor, "is_authenticated", False) else None
    actor_role = getattr(actor_obj, "role", "") if actor_obj is not None else ""
    return AuditLog.objects.create(
        actor=actor_obj,
        actor_role=actor_role,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        summary=summary[:255],
        details=details or {},
    )
