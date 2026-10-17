import uuid
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_db, require_roles
from app.models.transaction import (
    SalesDocumentType,
    Transaction,
    TransactionItem,
    TransactionStatus,
    TransactionType,
)
from app.models.user import RoleName, User
from app.schemas.transaction import SaleCreate, SaleHistoryRead, TransactionRead
from app.services.audit_service import log_action
from app.services.exceptions import BusinessRuleError
from app.services.sales_service import create_sale, void_sale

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
        await log_action(
            db, user_id=current_user.id, action="crear", entity="sale",
            entity_id=transaction.id,
            detail=f"{payload.document_type.value} {transaction.document_number or ''} total {transaction.total}",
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
async def list_sales(
    customer_id: uuid.UUID | None = None,
    document_type: SalesDocumentType | None = None,
    status_filter: TransactionStatus | None = Query(default=None, alias="status"),
    date_from: date | None = None,
    date_to: date | None = None,
    q: str | None = Query(default=None, max_length=30),
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_SELL)),
):
    """Historial de documentos del POS (ventas, proformas y remisiones).
    Filtrable por cliente, tipo de documento (ficha), estado, rango de fechas y
    numero de documento. Devuelve cada ficha enriquecida (cliente, bodega,
    cajero, items con producto y pagos) para mostrar el detalle completo."""
    stmt = (
        select(Transaction)
        .options(
            selectinload(Transaction.items).selectinload(TransactionItem.product),
            selectinload(Transaction.payments),
            selectinload(Transaction.customer),
            selectinload(Transaction.warehouse),
            selectinload(Transaction.user),
        )
        .where(Transaction.transaction_type == TransactionType.VENTA)
    )
    if customer_id is not None:
        stmt = stmt.where(Transaction.customer_id == customer_id)
    if document_type is not None:
        stmt = stmt.where(Transaction.document_type == document_type)
    if status_filter is not None:
        stmt = stmt.where(Transaction.status == status_filter)
    if date_from is not None:
        stmt = stmt.where(Transaction.created_at >= datetime.combine(date_from, time.min))
    if date_to is not None:
        # date_to inclusive: se toma hasta el inicio del dia siguiente
        stmt = stmt.where(Transaction.created_at < datetime.combine(date_to + timedelta(days=1), time.min))
    if q:
        stmt = stmt.where(Transaction.document_number.ilike(f"%{q}%"))

    stmt = stmt.order_by(Transaction.created_at.desc()).offset(offset).limit(limit)
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.post("/{transaction_id}/void", response_model=SaleHistoryRead)
async def void_sale_document(
    transaction_id: uuid.UUID,
    reason: str | None = Query(default=None, max_length=255),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles(RoleName.ADMINISTRADOR, RoleName.GERENCIA)),
):
    """Anula un documento del POS (requisito 3.6: control documental). Revierte
    el inventario (kardex DEVOLUCION_CLIENTE) y, si el turno de caja sigue
    abierto, registra el egreso del efectivo cobrado. Solo administrador y
    gerencia pueden anular."""
    stmt = (
        select(Transaction)
        .options(
            selectinload(Transaction.items).selectinload(TransactionItem.product),
            selectinload(Transaction.payments),
            selectinload(Transaction.customer),
            selectinload(Transaction.warehouse),
            selectinload(Transaction.user),
        )
        .where(Transaction.id == transaction_id)
    )
    result = await db.execute(stmt)
    transaction = result.scalar_one_or_none()
    if transaction is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Documento no encontrado")

    try:
        await void_sale(db, current_user, transaction, reason)
        await log_action(
            db, user_id=current_user.id, action="anular", entity="sale",
            entity_id=transaction.id, detail=f"{transaction.document_number or transaction.id}: {reason or 'sin motivo'}",
        )
        await db.commit()
    except BusinessRuleError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return transaction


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
