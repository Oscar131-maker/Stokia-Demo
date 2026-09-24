import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_roles
from app.models.transaction import CashRegister
from app.models.user import RoleName, User
from app.schemas.cash_register import (
    CashMovementCreate,
    CashMovementRead,
    CashRegisterClose,
    CashRegisterOpen,
    CashRegisterRead,
)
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
    except BusinessRuleError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    await db.commit()
    await db.refresh(register)
    return register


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
    except BusinessRuleError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    await db.commit()
    await db.refresh(register)
    return register
