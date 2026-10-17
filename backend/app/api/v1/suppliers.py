import uuid
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_db, require_roles
from app.models.actors import Supplier
from app.models.product import Product
from app.models.transaction import Transaction, TransactionItem, TransactionStatus, TransactionType
from app.models.user import RoleName, User
from app.schemas.actors import SupplierCostRow, SupplierCreate, SupplierRead, SupplierUpdate
from app.schemas.transaction import SaleHistoryRead
from app.services.audit_service import log_action

router = APIRouter(prefix="/suppliers", tags=["suppliers"])

_CAN_MANAGE = (RoleName.ADMINISTRADOR, RoleName.GERENCIA, RoleName.COMPRAS)


@router.get("", response_model=list[SupplierRead])
async def list_suppliers(
    q: str | None = None,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE)),
) -> list[Supplier]:
    stmt = select(Supplier).where(Supplier.active.is_(True))
    if q:
        like = f"%{q}%"
        stmt = stmt.where((Supplier.business_name.ilike(like)) | (Supplier.tax_id.ilike(like)))
    result = await db.execute(stmt.order_by(Supplier.business_name))
    return list(result.scalars().all())


@router.post("", response_model=SupplierRead, status_code=status.HTTP_201_CREATED)
async def create_supplier(
    payload: SupplierCreate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE)),
) -> Supplier:
    existing = await db.execute(select(Supplier).where(Supplier.tax_id == payload.tax_id))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ya existe un proveedor con ese RUC/cedula")

    supplier = Supplier(**payload.model_dump())
    db.add(supplier)
    await db.flush()
    await log_action(db, user_id=_current_user.id, action="crear", entity="supplier", entity_id=supplier.id, detail=supplier.business_name)
    await db.commit()
    await db.refresh(supplier)
    return supplier


@router.get("/{supplier_id}", response_model=SupplierRead)
async def get_supplier(
    supplier_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE)),
) -> Supplier:
    supplier = await db.get(Supplier, supplier_id)
    if supplier is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Proveedor no encontrado")
    return supplier


@router.patch("/{supplier_id}", response_model=SupplierRead)
async def update_supplier(
    supplier_id: uuid.UUID,
    payload: SupplierUpdate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE)),
) -> Supplier:
    supplier = await db.get(Supplier, supplier_id)
    if supplier is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Proveedor no encontrado")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(supplier, field, value)
    await log_action(db, user_id=_current_user.id, action="actualizar", entity="supplier", entity_id=supplier.id, detail=supplier.business_name)
    await db.commit()
    await db.refresh(supplier)
    return supplier


@router.delete("/{supplier_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_supplier(
    supplier_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE)),
) -> None:
    supplier = await db.get(Supplier, supplier_id)
    if supplier is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Proveedor no encontrado")
    supplier.active = False
    await log_action(db, user_id=_current_user.id, action="eliminar", entity="supplier", entity_id=supplier.id, detail=supplier.business_name)
    await db.commit()


@router.get("/cost-comparison/{product_id}", response_model=list[SupplierCostRow])
async def compare_supplier_costs(
    product_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE)),
) -> list[dict]:
    """Comparativo de costos por proveedor (requisito 3.4): para un producto,
    muestra ultimo costo, costo promedio y costo minimo pagado a cada proveedor,
    ordenado del mas barato al mas caro."""
    product = await db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Producto no encontrado")

    stmt = (
        select(
            Supplier.id,
            Supplier.business_name,
            func.max(Transaction.created_at).label("last_purchase_at"),
            func.min(TransactionItem.unit_cost).label("min_cost"),
            func.avg(TransactionItem.unit_cost).label("avg_cost"),
            func.sum(TransactionItem.quantity).label("total_quantity"),
        )
        .join(Transaction, Transaction.supplier_id == Supplier.id)
        .join(TransactionItem, TransactionItem.transaction_id == Transaction.id)
        .where(
            Transaction.transaction_type == TransactionType.COMPRA,
            Transaction.status == TransactionStatus.COMPLETADA,
            TransactionItem.product_id == product_id,
        )
        .group_by(Supplier.id, Supplier.business_name)
        .order_by(func.avg(TransactionItem.unit_cost))
    )
    rows = (await db.execute(stmt)).all()

    result: list[dict] = []
    for row in rows:
        last_cost_stmt = (
            select(TransactionItem.unit_cost)
            .join(Transaction, Transaction.id == TransactionItem.transaction_id)
            .where(
                Transaction.supplier_id == row.id,
                Transaction.transaction_type == TransactionType.COMPRA,
                Transaction.status == TransactionStatus.COMPLETADA,
                TransactionItem.product_id == product_id,
            )
            .order_by(Transaction.created_at.desc())
            .limit(1)
        )
        last_cost = (await db.execute(last_cost_stmt)).scalar_one_or_none()
        result.append(
            {
                "supplier_id": row.id,
                "supplier_name": row.business_name,
                "last_cost": last_cost,
                "avg_cost": Decimal(str(row.avg_cost)).quantize(Decimal("0.0001")) if row.avg_cost is not None else None,
                "min_cost": row.min_cost,
                "total_quantity": row.total_quantity,
                "last_purchase_at": row.last_purchase_at,
            }
        )
    return result


@router.get("/{supplier_id}/purchases", response_model=list[SaleHistoryRead])
async def get_supplier_purchases(
    supplier_id: uuid.UUID,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(default=200, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE)),
) -> list[Transaction]:
    """Historial de compras del proveedor (requisito 3.4): cada recepcion con
    items, productos, bodega y usuario que la registro."""
    supplier = await db.get(Supplier, supplier_id)
    if supplier is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Proveedor no encontrado")

    stmt = (
        select(Transaction)
        .options(
            selectinload(Transaction.items).selectinload(TransactionItem.product),
            selectinload(Transaction.payments),
            selectinload(Transaction.customer),
            selectinload(Transaction.supplier),
            selectinload(Transaction.warehouse),
            selectinload(Transaction.user),
        )
        .where(
            Transaction.supplier_id == supplier_id,
            Transaction.transaction_type == TransactionType.COMPRA,
        )
        .order_by(Transaction.created_at.desc())
        .limit(limit)
    )
    if date_from is not None:
        stmt = stmt.where(Transaction.created_at >= datetime.combine(date_from, time.min))
    if date_to is not None:
        stmt = stmt.where(Transaction.created_at < datetime.combine(date_to + timedelta(days=1), time.min))
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.get("/{supplier_id}/costs", response_model=list[dict])
async def get_supplier_costs(
    supplier_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE)),
) -> list[dict]:
    """Ultimo costo y costo promedio pagados a este proveedor por producto."""
    supplier = await db.get(Supplier, supplier_id)
    if supplier is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Proveedor no encontrado")

    stmt = (
        select(
            Product.id,
            Product.code,
            Product.name,
            func.max(Transaction.created_at).label("last_purchase_at"),
            func.sum(TransactionItem.quantity).label("total_quantity"),
            func.avg(TransactionItem.unit_cost).label("avg_cost"),
        )
        .join(TransactionItem, TransactionItem.product_id == Product.id)
        .join(Transaction, Transaction.id == TransactionItem.transaction_id)
        .where(
            Transaction.supplier_id == supplier_id,
            Transaction.transaction_type == TransactionType.COMPRA,
            Transaction.status == TransactionStatus.COMPLETADA,
        )
        .group_by(Product.id, Product.code, Product.name)
        .order_by(Product.name)
    )
    rows = (await db.execute(stmt)).all()
    result: list[dict] = []
    for row in rows:
        last_cost_stmt = (
            select(TransactionItem.unit_cost)
            .join(Transaction, Transaction.id == TransactionItem.transaction_id)
            .where(
                Transaction.supplier_id == supplier_id,
                Transaction.transaction_type == TransactionType.COMPRA,
                Transaction.status == TransactionStatus.COMPLETADA,
                TransactionItem.product_id == row.id,
            )
            .order_by(Transaction.created_at.desc())
            .limit(1)
        )
        last_cost = (await db.execute(last_cost_stmt)).scalar_one_or_none()
        result.append(
            {
                "product_id": row.id,
                "product_code": row.code,
                "product_name": row.name,
                "last_cost": last_cost,
                "avg_cost": Decimal(str(row.avg_cost)).quantize(Decimal("0.0001")) if row.avg_cost is not None else None,
                "total_quantity": row.total_quantity,
                "last_purchase_at": row.last_purchase_at,
            }
        )
    return result
