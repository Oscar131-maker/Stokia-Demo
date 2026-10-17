import uuid
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_db, require_roles
from app.models.transaction import CashMovement, CashRegister, CashRegisterStatus
from app.models.user import RoleName, User
from app.schemas.cash_register import (
    CashMovementCreate,
    CashMovementRead,
    CashRegisterClose,
    CashRegisterHistoryRead,
    CashRegisterOpen,
    CashRegisterRead,
)
from app.services.audit_service import log_action
from app.services.cash_service import (
    add_cash_movement,
    close_register,
    get_open_register_for_user,
    open_register,
)
from app.services.exceptions import BusinessRuleError

router = APIRouter(prefix="/cash-registers", tags=["cash-registers"])

_CAN_OPERATE_CASH = (RoleName.ADMINISTRADOR, RoleName.GERENCIA, RoleName.CAJERO)


@router.get("/current", response_model=CashRegisterRead | None)
async def get_current_register(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles(*_CAN_OPERATE_CASH)),
):
    return await get_open_register_for_user(db, current_user.id)


@router.post("/open", response_model=CashRegisterRead, status_code=status.HTTP_201_CREATED)
async def open_cash_register(
    payload: CashRegisterOpen,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles(*_CAN_OPERATE_CASH)),
):
    try:
        register = await open_register(db, current_user.id, payload.opening_amount, payload.notes)
        await log_action(db, user_id=current_user.id, action="abrir", entity="cash_register", entity_id=register.id, detail=f"apertura {payload.opening_amount}")
    except BusinessRuleError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    await db.commit()
    await db.refresh(register)
    return register


@router.get("/history", response_model=list[CashRegisterHistoryRead])
async def list_registers(
    status_filter: CashRegisterStatus | None = Query(default=None, alias="status"),
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_OPERATE_CASH)),
) -> list[CashRegister]:
    """Historial de turnos de caja (requisito 3.7): aperturas, cierres, arqueos
    y diferencias, con los usuarios que abrieron y cerraron cada turno."""
    stmt = select(CashRegister).options(
        selectinload(CashRegister.opened_by),
        selectinload(CashRegister.closed_by),
    )
    if status_filter is not None:
        stmt = stmt.where(CashRegister.status == status_filter)
    if date_from is not None:
        stmt = stmt.where(CashRegister.opened_at >= datetime.combine(date_from, time.min))
    if date_to is not None:
        stmt = stmt.where(CashRegister.opened_at < datetime.combine(date_to + timedelta(days=1), time.min))
    stmt = stmt.order_by(CashRegister.opened_at.desc()).offset(offset).limit(limit)
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.get("/{register_id}/movements", response_model=list[CashMovementRead])
async def list_register_movements(
    register_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_OPERATE_CASH)),
) -> list[CashMovement]:
    """Movimientos manuales (ingresos/egresos) de un turno de caja, incluidos
    los egresos automaticos por anulacion de ventas."""
    register = await db.get(CashRegister, register_id)
    if register is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Caja no encontrada")
    stmt = (
        select(CashMovement)
        .where(CashMovement.cash_register_id == register_id)
        .order_by(CashMovement.created_at.desc())
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.post("/{register_id}/movements", response_model=CashMovementRead, status_code=status.HTTP_201_CREATED)
async def create_cash_movement(
    register_id: uuid.UUID,
    payload: CashMovementCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles(*_CAN_OPERATE_CASH)),
):
    """Ingresos/egresos manuales de caja (requisito 3.7)."""
    register = await db.get(CashRegister, register_id)
    if register is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Caja no encontrada")

    try:
        movement = await add_cash_movement(
            db, register, current_user.id, payload.movement_type, payload.amount, payload.concept
        )
        await log_action(
            db, user_id=current_user.id, action="crear", entity="cash_movement",
            entity_id=movement.id, detail=f"{payload.movement_type.value} {payload.amount}: {payload.concept}",
        )
    except BusinessRuleError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    await db.commit()
    await db.refresh(movement)
    return movement


@router.post("/{register_id}/close", response_model=CashRegisterRead)
async def close_cash_register(
    register_id: uuid.UUID,
    payload: CashRegisterClose,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles(*_CAN_OPERATE_CASH)),
):
    """Cierre diario con arqueo de efectivo y calculo automatico de la diferencia
    de caja (requisito 3.7)."""
    register = await db.get(CashRegister, register_id)
    if register is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Caja no encontrada")

    try:
        register = await close_register(db, register, current_user.id, payload.counted_amount, payload.notes)
        await log_action(
            db, user_id=current_user.id, action="cerrar", entity="cash_register",
            entity_id=register.id, detail=f"diferencia {register.difference}",
        )
    except BusinessRuleError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    await db.commit()
    await db.refresh(register)
    return register
