import uuid
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.transaction import (
    CashMovement,
    CashMovementType,
    CashRegister,
    CashRegisterStatus,
    Payment,
    PaymentMethod,
    Transaction,
    TransactionStatus,
)
from app.services.exceptions import CashRegisterAlreadyOpenError, CashRegisterClosedError


async def get_open_register_for_user(db: AsyncSession, user_id: uuid.UUID) -> CashRegister | None:
    stmt = select(CashRegister).where(
        CashRegister.opened_by_id == user_id,
        CashRegister.status == CashRegisterStatus.ABIERTA,
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def require_open_register(db: AsyncSession, user_id: uuid.UUID) -> CashRegister:
    """Regla de negocio (Fase 2 - Flujo de Ventas): 'VERIFICAR estado de caja.
    SI caja != Abierta, ENTONCES RECHAZAR operacion.'"""
    register = await get_open_register_for_user(db, user_id)
    if register is None:
        raise CashRegisterClosedError()
    return register


async def open_register(db: AsyncSession, user_id: uuid.UUID, opening_amount: Decimal, notes: str | None) -> CashRegister:
    existing = await get_open_register_for_user(db, user_id)
    if existing is not None:
        raise CashRegisterAlreadyOpenError()

    register = CashRegister(
        opened_by_id=user_id,
        status=CashRegisterStatus.ABIERTA,
        opening_amount=opening_amount,
        notes=notes,
    )
    db.add(register)
    await db.flush()
    return register


async def add_cash_movement(
    db: AsyncSession, register: CashRegister, user_id: uuid.UUID, movement_type: CashMovementType, amount: Decimal, concept: str
) -> CashMovement:
    if register.status != CashRegisterStatus.ABIERTA:
        raise CashRegisterClosedError("No se pueden registrar movimientos en una caja cerrada")

    movement = CashMovement(
        cash_register_id=register.id,
        user_id=user_id,
        movement_type=movement_type,
        amount=amount,
        concept=concept,
    )
    db.add(movement)
    await db.flush()
    return movement


async def compute_expected_amount(db: AsyncSession, register: CashRegister) -> Decimal:
    """Efectivo esperado = apertura + ingresos manuales - egresos manuales + ventas
    cobradas en efectivo asociadas a esta caja."""
    ingresos_stmt = select(func.coalesce(func.sum(CashMovement.amount), 0)).where(
        CashMovement.cash_register_id == register.id, CashMovement.movement_type == CashMovementType.INGRESO
    )
    egresos_stmt = select(func.coalesce(func.sum(CashMovement.amount), 0)).where(
        CashMovement.cash_register_id == register.id, CashMovement.movement_type == CashMovementType.EGRESO
    )
    ventas_efectivo_stmt = (
        select(func.coalesce(func.sum(Payment.amount), 0))
        .join(Transaction, Payment.transaction_id == Transaction.id)
        .where(
            Transaction.cash_register_id == register.id,
            Transaction.status == TransactionStatus.COMPLETADA,
            Payment.method == PaymentMethod.EFECTIVO,
        )
    )

    ingresos = (await db.execute(ingresos_stmt)).scalar_one()
    egresos = (await db.execute(egresos_stmt)).scalar_one()
    ventas_efectivo = (await db.execute(ventas_efectivo_stmt)).scalar_one()

    return Decimal(register.opening_amount) + Decimal(ingresos) - Decimal(egresos) + Decimal(ventas_efectivo)


async def close_register(
    db: AsyncSession, register: CashRegister, closed_by_id: uuid.UUID, counted_amount: Decimal, notes: str | None
) -> CashRegister:
    """Cierre diario con arqueo: calcula el efectivo esperado, compara contra el
    efectivo contado fisicamente y determina la diferencia de caja (sobrante/faltante)."""
    if register.status != CashRegisterStatus.ABIERTA:
        raise CashRegisterClosedError("La caja ya se encuentra cerrada")

    expected = await compute_expected_amount(db, register)

    register.expected_amount = expected
    register.counted_amount = counted_amount
    register.difference = counted_amount - expected
    register.status = CashRegisterStatus.CERRADA
    register.closed_by_id = closed_by_id
    register.closed_at = datetime.now(timezone.utc)
    if notes:
        register.notes = notes

    await db.flush()
    return register
