import uuid
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_db, require_roles
from app.models.audit import AuditLog
from app.models.user import RoleName, User
from app.schemas.audit import AuditLogRead

router = APIRouter(prefix="/audit", tags=["audit"])


@router.get("", response_model=list[AuditLogRead])
async def list_audit_log(
    user_id: uuid.UUID | None = None,
    entity: str | None = Query(default=None, max_length=50),
    action: str | None = Query(default=None, max_length=30),
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(RoleName.ADMINISTRADOR, RoleName.GERENCIA)),
) -> list[AuditLog]:
    """Bitacora de auditoria (requisito 3.9: 'Trazabilidad de acciones dentro
    del sistema'). Filtrable por usuario, entidad, accion y rango de fechas.
    Solo administrador y gerencia pueden consultarla."""
    stmt = select(AuditLog).options(selectinload(AuditLog.user))
    if user_id is not None:
        stmt = stmt.where(AuditLog.user_id == user_id)
    if entity is not None:
        stmt = stmt.where(AuditLog.entity == entity)
    if action is not None:
        stmt = stmt.where(AuditLog.action == action)
    if date_from is not None:
        stmt = stmt.where(AuditLog.created_at >= datetime.combine(date_from, time.min))
    if date_to is not None:
        stmt = stmt.where(AuditLog.created_at < datetime.combine(date_to + timedelta(days=1), time.min))
    stmt = stmt.order_by(AuditLog.created_at.desc()).offset(offset).limit(limit)
    result = await db.execute(stmt)
    return list(result.scalars().all())
