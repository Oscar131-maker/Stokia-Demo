import uuid
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_db, require_roles
from app.models.transaction import Transaction, TransactionItem, TransactionType
from app.models.user import RoleName, User
from app.schemas.transaction import PurchaseCreate, SaleHistoryRead, TransactionRead
from app.services.audit_service import log_action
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
        await log_action(
            db, user_id=current_user.id, action="crear", entity="purchase",
            entity_id=transaction.id, detail=f"compra total {transaction.total}",
        )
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


@router.get("", response_model=list[SaleHistoryRead])
async def list_purchases(
    supplier_id: uuid.UUID | None = None,
    warehouse_id: uuid.UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_PURCHASE)),
):
    """Historial de recepciones de compra (requisitos 3.4/3.5): filtrable por
    proveedor, bodega y rango de fechas. Devuelve cada documento enriquecido
    (proveedor, bodega, usuario, items con producto) para el listado y detalle."""
    stmt = (
        select(Transaction)
        .options(
            selectinload(Transaction.items).selectinload(TransactionItem.product),
            selectinload(Transaction.payments),
            selectinload(Transaction.supplier),
            selectinload(Transaction.warehouse),
            selectinload(Transaction.user),
        )
        .where(Transaction.transaction_type == TransactionType.COMPRA)
    )
    if supplier_id is not None:
        stmt = stmt.where(Transaction.supplier_id == supplier_id)
    if warehouse_id is not None:
        stmt = stmt.where(Transaction.warehouse_id == warehouse_id)
    if date_from is not None:
        stmt = stmt.where(Transaction.created_at >= datetime.combine(date_from, time.min))
    if date_to is not None:
        stmt = stmt.where(Transaction.created_at < datetime.combine(date_to + timedelta(days=1), time.min))
    stmt = stmt.order_by(Transaction.created_at.desc()).offset(offset).limit(limit)
    result = await db.execute(stmt)
    return list(result.scalars().all())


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
