import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_db, require_roles
from app.models.transaction import Transaction
from app.models.user import RoleName, User
from app.schemas.transaction import PurchaseCreate, TransactionRead
from app.services.exceptions import BusinessRuleError
from app.services.purchase_service import receive_purchase

router = APIRouter(prefix="/purchases", tags=["purchases"])

_CAN_PURCHASE = (RoleName.ADMINISTRADOR, RoleName.GERENCIA, RoleName.COMPRAS)


@router.post("", response_model=TransactionRead, status_code=status.HTTP_201_CREATED)
async def register_purchase(
    payload: PurchaseCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles(*_CAN_PURCHASE)),
):
    """Recepcion de mercaderia (requisito 3.5): actualiza el Costo Promedio
    Ponderado, incrementa existencias en la bodega de destino y registra el
    ingreso en Kardex. Operacion atomica."""
    try:
        transaction = await receive_purchase(db, current_user, payload)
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
async def get_purchase(
    transaction_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_PURCHASE)),
):
    stmt = (
        select(Transaction)
        .options(selectinload(Transaction.items), selectinload(Transaction.payments))
        .where(Transaction.id == transaction_id)
    )
    result = await db.execute(stmt)
    transaction = result.scalar_one_or_none()
    if transaction is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Compra no encontrada")
    return transaction
