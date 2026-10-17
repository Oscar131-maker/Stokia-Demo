import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.transaction import (
    PaymentMethod,
    SalesDocumentType,
    TransactionStatus,
    TransactionType,
)
from app.schemas.product import ProductRead
from app.schemas.inventory import WarehouseRead
from app.schemas.actors import CustomerRead, SupplierRead
from app.schemas.user import UserRead


class SaleItemCreate(BaseModel):
    product_id: uuid.UUID
    quantity: Decimal = Field(gt=0)
    unit_price: Decimal = Field(ge=0)
    discount: Decimal = Field(default=Decimal("0"), ge=0)


class PaymentCreate(BaseModel):
    method: PaymentMethod
    amount: Decimal = Field(gt=0)
    reference: str | None = None


class SaleCreate(BaseModel):
    """Payload del POS. document_type determina el flujo de negocio (ver Fase 2:
    Proforma no toca inventario/caja; Venta y Remision si deducen inventario;
    solo Venta registra pago/ingreso de caja)."""

    document_type: SalesDocumentType
    warehouse_id: uuid.UUID
    customer_id: uuid.UUID | None = None
    items: list[SaleItemCreate] = Field(min_length=1)
    payments: list[PaymentCreate] = Field(default_factory=list)
    discount: Decimal = Field(default=Decimal("0"), ge=0)
    tax: Decimal = Field(default=Decimal("0"), ge=0)
    notes: str | None = None

    @model_validator(mode="after")
    def validar_pagos_si_es_venta(self) -> "SaleCreate":
        if self.document_type == SalesDocumentType.VENTA and not self.payments:
            raise ValueError("Una Venta requiere al menos un metodo de pago")
        return self


class PurchaseItemCreate(BaseModel):
    product_id: uuid.UUID
    quantity: Decimal = Field(gt=0)
    unit_cost: Decimal = Field(ge=0)


class PurchaseCreate(BaseModel):
    """Recepcion de mercaderia. Actualiza el Costo Promedio Ponderado del producto
    (nunca sobreescribe ciegamente con el ultimo costo) e incrementa existencias
    en la bodega de destino (ver Fase 2: Flujo de Abastecimiento)."""

    supplier_id: uuid.UUID
    warehouse_id: uuid.UUID
    items: list[PurchaseItemCreate] = Field(min_length=1)
    notes: str | None = None


class TransactionItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    quantity: Decimal
    unit_cost: Decimal
    unit_price: Decimal
    discount: Decimal
    subtotal: Decimal


class PaymentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    method: PaymentMethod
    amount: Decimal
    reference: str | None


class TransactionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    transaction_type: TransactionType
    document_type: SalesDocumentType | None
    status: TransactionStatus
    document_number: str | None
    customer_id: uuid.UUID | None
    supplier_id: uuid.UUID | None
    warehouse_id: uuid.UUID
    cash_register_id: uuid.UUID | None
    user_id: uuid.UUID
    subtotal: Decimal
    discount: Decimal
    tax: Decimal
    total: Decimal
    notes: str | None
    created_at: datetime
    items: list[TransactionItemRead]
    payments: list[PaymentRead]


class CustomerSaleItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    quantity: Decimal
    unit_cost: Decimal
    unit_price: Decimal
    discount: Decimal
    subtotal: Decimal
    product: ProductRead | None = None


class CustomerSaleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    transaction_type: TransactionType
    document_type: SalesDocumentType | None
    status: TransactionStatus
    document_number: str | None
    customer_id: uuid.UUID | None
    supplier_id: uuid.UUID | None
    warehouse_id: uuid.UUID
    cash_register_id: uuid.UUID | None
    user_id: uuid.UUID
    subtotal: Decimal
    discount: Decimal
    tax: Decimal
    total: Decimal
    notes: str | None
    created_at: datetime
    warehouse: WarehouseRead | None = None
    items: list[CustomerSaleItemRead]
    payments: list[PaymentRead]


class SaleHistoryItemRead(TransactionItemRead):
    """Linea de detalle con el producto resuelto (para el historial del POS)."""

    product: ProductRead | None = None


class SaleHistoryRead(BaseModel):
    """Documento de venta enriquecido para el listado del historial: incluye
    cliente, bodega, cajero (user), items con producto y pagos, para renderizar
    la factura/ficha completa sin llamadas adicionales."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    transaction_type: TransactionType
    document_type: SalesDocumentType | None
    status: TransactionStatus
    document_number: str | None
    customer_id: uuid.UUID | None
    supplier_id: uuid.UUID | None
    warehouse_id: uuid.UUID
    cash_register_id: uuid.UUID | None
    user_id: uuid.UUID
    subtotal: Decimal
    discount: Decimal
    tax: Decimal
    total: Decimal
    notes: str | None
    created_at: datetime
    customer: CustomerRead | None = None
    supplier: SupplierRead | None = None
    warehouse: WarehouseRead | None = None
    user: UserRead | None = None
    items: list[SaleHistoryItemRead]
    payments: list[PaymentRead]
