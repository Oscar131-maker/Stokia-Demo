import uuid
from decimal import Decimal

from pydantic import BaseModel


class TopProductItem(BaseModel):
    product_id: uuid.UUID
    code: str
    name: str
    total_quantity: Decimal
    total_amount: Decimal


class LowStockItem(BaseModel):
    product_id: uuid.UUID
    warehouse_id: uuid.UUID
    product_code: str
    product_name: str
    warehouse_name: str
    quantity: Decimal
    min_stock: Decimal


class DashboardSummary(BaseModel):
    ventas_hoy: Decimal
    ventas_mes: Decimal
    top_productos: list[TopProductItem]
    inventario_valorizado: Decimal
    productos_bajo_stock: list[LowStockItem]


class SalesReportRow(BaseModel):
    """Fila del reporte de ventas agrupado (requisito 3.8: ventas por periodo,
    usuario, producto y categoria). `total` suma los subtotales de linea
    (cantidad * precio - descuento de linea)."""

    key: str
    label: str
    transactions_count: int
    quantity: Decimal
    total: Decimal
