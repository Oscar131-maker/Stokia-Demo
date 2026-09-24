from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_roles
from app.models.inventory import Inventory, Warehouse
from app.models.product import Product
from app.models.transaction import SalesDocumentType, Transaction, TransactionItem, TransactionStatus, TransactionType
from app.models.user import RoleName
from app.schemas.reports import DashboardSummary, LowStockItem, TopProductItem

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
