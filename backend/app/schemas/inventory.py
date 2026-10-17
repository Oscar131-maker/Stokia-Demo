import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.inventory import MovementType


class WarehouseCreate(BaseModel):
    code: str = Field(max_length=20)
    name: str = Field(max_length=150)
    address: str | None = None


class WarehouseRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    address: str | None
    active: bool


class WarehouseUpdate(BaseModel):
    code: str | None = Field(default=None, max_length=20)
    name: str | None = Field(default=None, max_length=150)
    address: str | None = None
    active: bool | None = None


class InventoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    warehouse_id: uuid.UUID
    quantity: Decimal
    min_stock: Decimal
    is_low_stock: bool


class InventorySetMinStock(BaseModel):
    min_stock: Decimal = Field(ge=0)


class StockAdjustment(BaseModel):
    """Ajuste manual de inventario (positivo o negativo), fuera del flujo de venta/compra."""

    product_id: uuid.UUID
    warehouse_id: uuid.UUID
    quantity: Decimal = Field(gt=0)
    positive: bool  # True = ajuste_positivo, False = ajuste_negativo
    notes: str | None = None


class ProductInventoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    warehouse_id: uuid.UUID
    warehouse_name: str
    quantity: Decimal


class KardexRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    warehouse_id: uuid.UUID
    movement_type: MovementType
    quantity: Decimal
    unit_cost: Decimal
    balance_after: Decimal
    user_id: uuid.UUID
    reference_type: str
    reference_id: uuid.UUID | None
    notes: str | None
    created_at: datetime


class KardexEntryRead(KardexRead):
    """Movimiento de kardex enriquecido con producto, bodega y usuario resueltos,
    para mostrar el libro contable de inventario sin llamadas adicionales."""

    product: "ProductRead | None" = None
    warehouse: "WarehouseRead | None" = None
    user: "UserRead | None" = None


# Resolucion de forward refs (imports al final para evitar ciclos: product -> ... -> inventory)
from app.schemas.product import ProductRead  # noqa: E402
from app.schemas.user import UserRead  # noqa: E402

KardexEntryRead.model_rebuild()
