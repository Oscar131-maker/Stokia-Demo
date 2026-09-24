import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_db, require_roles
from app.models.transaction import Transaction
from app.models.user import RoleName, User
from app.schemas.transaction import SaleCreate, TransactionRead
from app.services.exceptions import BusinessRuleError
from app.services.sales_service import create_sale

router = APIRouter(prefix="/sales", tags=["sales"])

_CAN_SELL = (RoleName.ADMINISTRADOR, RoleName.GERENCIA, RoleName.CAJERO)


@router.post("", response_model=TransactionRead, status_code=status.HTTP_201_CREATED)
async def register_sale(
    payload: SaleCreate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles(*_CAN_SELL)),
):
    """Punto de venta: Venta, Proforma o Remision (requisito 3.6). Toda la
    operacion (validacion de caja, deduccion de inventario, kardex y pagos) es
    atomica: si algo falla se revierte todo (rollback) y no queda inventario o
    caja en un estado inconsistente."""
    try:
        transaction = await create_sale(db, current_user, payload, background_tasks)
        await db.commit()
    except BusinessRuleError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    stmt = (
        select(Transaction)
        .options(selectinload(Transaction.items), selectinload(Transaction.payments))
        .where(Transaction.id == transaction.id)
    )
    result = await db.execute(stmt)
    return result.scalar_one()


@router.get("/{transaction_id}", response_model=TransactionRead)
async def get_sale(
    transaction_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_SELL)),
):
    stmt = (
        select(Transaction)
        .options(selectinload(Transaction.items), selectinload(Transaction.payments))
        .where(Transaction.id == transaction_id)
    )
    result = await db.execute(stmt)
    transaction = result.scalar_one_or_none()
    if transaction is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Venta no encontrada")
    return transaction
