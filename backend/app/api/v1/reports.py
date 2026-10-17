import uuid
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_roles
from app.models.inventory import Inventory, Warehouse
from app.models.product import Product
from app.models.transaction import SalesDocumentType, Transaction, TransactionItem, TransactionStatus, TransactionType
from app.models.user import RoleName, User
from app.schemas.reports import DashboardSummary, LowStockItem, SalesReportRow, TopProductItem

router = APIRouter(prefix="/reports", tags=["reports"])

_CAN_VIEW_REPORTS = (RoleName.ADMINISTRADOR, RoleName.GERENCIA)


def _completed_sales_filter():
    return (
        Transaction.transaction_type == TransactionType.VENTA,
        Transaction.document_type == SalesDocumentType.VENTA,
        Transaction.status == TransactionStatus.COMPLETADA,
    )


@router.get("/dashboard", response_model=DashboardSummary)
async def get_dashboard(
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_VIEW_REPORTS)),
) -> DashboardSummary:
    """Tablero gerencial (requisito 3.8): ventas del dia, ventas del mes, top
    productos vendidos e inventario valorizado, en tiempo real."""
    now = datetime.now(timezone.utc)
    start_of_day = now.replace(hour=0, minute=0, second=0, microsecond=0)
    start_of_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    ventas_hoy_stmt = select(func.coalesce(func.sum(Transaction.total), 0)).where(
        *_completed_sales_filter(), Transaction.created_at >= start_of_day
    )
    ventas_mes_stmt = select(func.coalesce(func.sum(Transaction.total), 0)).where(
        *_completed_sales_filter(), Transaction.created_at >= start_of_month
    )
    ventas_hoy = Decimal((await db.execute(ventas_hoy_stmt)).scalar_one())
    ventas_mes = Decimal((await db.execute(ventas_mes_stmt)).scalar_one())

    top_stmt = (
        select(
            Product.id,
            Product.code,
            Product.name,
            func.coalesce(func.sum(TransactionItem.quantity), 0).label("total_quantity"),
            func.coalesce(func.sum(TransactionItem.subtotal), 0).label("total_amount"),
        )
        .join(TransactionItem, TransactionItem.product_id == Product.id)
        .join(Transaction, Transaction.id == TransactionItem.transaction_id)
        .where(*_completed_sales_filter(), Transaction.created_at >= start_of_month)
        .group_by(Product.id, Product.code, Product.name)
        .order_by(func.sum(TransactionItem.quantity).desc())
        .limit(10)
    )
    top_rows = (await db.execute(top_stmt)).all()
    top_productos = [
        TopProductItem(
            product_id=row.id, code=row.code, name=row.name, total_quantity=row.total_quantity, total_amount=row.total_amount
        )
        for row in top_rows
    ]

    valorizado_stmt = select(func.coalesce(func.sum(Inventory.quantity * Product.base_cost), 0)).join(
        Product, Product.id == Inventory.product_id
    )
    inventario_valorizado = Decimal((await db.execute(valorizado_stmt)).scalar_one())

    low_stock_stmt = (
        select(Inventory, Product.code, Product.name, Warehouse.name)
        .join(Product, Product.id == Inventory.product_id)
        .join(Warehouse, Warehouse.id == Inventory.warehouse_id)
        .where(Inventory.quantity <= Inventory.min_stock)
    )
    low_stock_rows = (await db.execute(low_stock_stmt)).all()
    productos_bajo_stock = [
        LowStockItem(
            product_id=inv.product_id,
            warehouse_id=inv.warehouse_id,
            product_code=code,
            product_name=name,
            warehouse_name=warehouse_name,
            quantity=inv.quantity,
            min_stock=inv.min_stock,
        )
        for inv, code, name, warehouse_name in low_stock_rows
    ]

    return DashboardSummary(
        ventas_hoy=ventas_hoy,
        ventas_mes=ventas_mes,
        top_productos=top_productos,
        inventario_valorizado=inventario_valorizado,
        productos_bajo_stock=productos_bajo_stock,
    )


_GROUP_COLUMNS = {
    "dia": func.to_char(func.date_trunc("day", Transaction.created_at), "YYYY-MM-DD"),
    "usuario": Transaction.user_id,
    "producto": TransactionItem.product_id,
    "categoria": func.coalesce(Product.category, "Sin categoria"),
}


@router.get("/sales", response_model=list[SalesReportRow])
async def get_sales_report(
    group_by: str = Query(default="dia", pattern="^(dia|usuario|producto|categoria)$"),
    date_from: date | None = None,
    date_to: date | None = None,
    user_id: uuid.UUID | None = None,
    product_id: uuid.UUID | None = None,
    category: str | None = None,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_VIEW_REPORTS)),
) -> list[SalesReportRow]:
    """Reporte de ventas filtrable y agrupable (requisito 3.8: 'Ventas por
    periodo, usuario, producto y categoria').

    Solo cuenta documentos tipo Venta completados (las remisiones no son ingreso
    y las proformas son cotizaciones). `total` suma los subtotales de linea;
    `transactions_count` cuenta documentos distintos."""
    group_col = _GROUP_COLUMNS[group_by]

    stmt = (
        select(
            group_col.label("key"),
            func.count(func.distinct(Transaction.id)).label("transactions_count"),
            func.coalesce(func.sum(TransactionItem.quantity), 0).label("quantity"),
            func.coalesce(func.sum(TransactionItem.subtotal), 0).label("total"),
        )
        .join(TransactionItem, TransactionItem.transaction_id == Transaction.id)
        .join(Product, Product.id == TransactionItem.product_id)
        .where(*_completed_sales_filter())
        .group_by(group_col)
    )
    if date_from is not None:
        stmt = stmt.where(Transaction.created_at >= datetime.combine(date_from, time.min))
    if date_to is not None:
        stmt = stmt.where(Transaction.created_at < datetime.combine(date_to + timedelta(days=1), time.min))
    if user_id is not None:
        stmt = stmt.where(Transaction.user_id == user_id)
    if product_id is not None:
        stmt = stmt.where(TransactionItem.product_id == product_id)
    if category is not None:
        stmt = stmt.where(func.coalesce(Product.category, "Sin categoria") == category)

    stmt = stmt.order_by(group_col)
    rows = (await db.execute(stmt)).all()

    # Etiquetas legibles segun la agrupacion
    labels: dict = {}
    if group_by == "usuario":
        user_ids = [row.key for row in rows]
        users = (await db.execute(select(User).where(User.id.in_(user_ids)))).scalars().all() if user_ids else []
        labels = {u.id: u.full_name for u in users}
    elif group_by == "producto":
        product_ids = [row.key for row in rows]
        products = (await db.execute(select(Product).where(Product.id.in_(product_ids)))).scalars().all() if product_ids else []
        labels = {p.id: f"{p.code} - {p.name}" for p in products}

    return [
        SalesReportRow(
            key=str(row.key),
            label=labels.get(row.key, str(row.key)),
            transactions_count=row.transactions_count,
            quantity=row.quantity,
            total=row.total,
        )
        for row in rows
    ]
