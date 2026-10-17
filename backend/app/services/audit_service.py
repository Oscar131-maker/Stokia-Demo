import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditLog


async def log_action(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    action: str,
    entity: str,
    entity_id: uuid.UUID | str | None = None,
    detail: str | None = None,
) -> AuditLog:
    """Registra una accion en la bitacora de auditoria (requisito 3.9).

    Se debe llamar dentro de la misma transaccion del endpoint para que la
    auditoria sea atomica con la operacion auditada: si la operacion hace
    rollback, el registro de auditoria tambien se revierte (no quedan rastros
    de operaciones que nunca se aplicaron)."""
    entry = AuditLog(
        user_id=user_id,
        action=action,
        entity=entity,
        entity_id=str(entity_id) if entity_id is not None else None,
        detail=detail,
    )
    db.add(entry)
    await db.flush()
    return entry
