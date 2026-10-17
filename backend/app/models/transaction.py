import enum
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Numeric, String, func
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import TimestampMixin

MONEY = Numeric(14, 4)
QUANTITY = Numeric(14, 4)


class CashRegisterStatus(str, enum.Enum):
    ABIERTA = "abierta"
    CERRADA = "cerrada"


class CashRegister(Base, TimestampMixin):
    """Turno de caja. Una venta solo puede registrarse si existe una caja en estado
    ABIERTA para el usuario/punto de venta (ver regla de negocio en Fase 2)."""

    __tablename__ = "cash_registers"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    status: Mapped[CashRegisterStatus] = mapped_column(
        SAEnum(CashRegisterStatus, name="cash_register_status_enum", native_enum=True),
        default=CashRegisterStatus.ABIERTA,
        nullable=False,
    )

    opened_by_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    closed_by_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)

    opening_amount: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=0)
    # Efectivo esperado al cierre = apertura + ingresos - egresos + ventas en efectivo (calculado en Fase 2)
    expected_amount: Mapped[Decimal | None] = mapped_column(MONEY, nullable=True)
    # Efectivo contado fisicamente durante el arqueo
    counted_amount: Mapped[Decimal | None] = mapped_column(MONEY, nullable=True)
    # Diferencia de caja = counted_amount - expected_amount (sobrante/faltante)
    difference: Mapped[Decimal | None] = mapped_column(MONEY, nullable=True)

    opened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)

    movements: Mapped[list["CashMovement"]] = relationship(back_populates="cash_register", cascade="all, delete-orphan")
    transactions: Mapped[list["Transaction"]] = relationship(back_populates="cash_register")
    opened_by: Mapped["User"] = relationship(foreign_keys=[opened_by_id])
    closed_by: Mapped["User | None"] = relationship(foreign_keys=[closed_by_id])

    def __repr__(self) -> str:
        return f"<CashRegister {self.id} {self.status.value}>"


class CashMovementType(str, enum.Enum):
    INGRESO = "ingreso"
    EGRESO = "egreso"


class CashMovement(Base, TimestampMixin):
    """Ingreso/egreso manual de caja (no asociado directamente a una venta), p.ej.
    retiro de efectivo, pago de un gasto menor, etc."""

    __tablename__ = "cash_movements"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    cash_register_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("cash_registers.id"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)

    movement_type: Mapped[CashMovementType] = mapped_column(
        SAEnum(CashMovementType, name="cash_movement_type_enum", native_enum=True), nullable=False
    )
    amount: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    concept: Mapped[str] = mapped_column(String(255), nullable=False)

    cash_register: Mapped["CashRegister"] = relationship(back_populates="movements")

    def __repr__(self) -> str:
        return f"<CashMovement {self.movement_type.value} {self.amount}>"


class TransactionType(str, enum.Enum):
    VENTA = "venta"
    COMPRA = "compra"


class SalesDocumentType(str, enum.Enum):
    """Solo aplica cuando TransactionType == VENTA."""

    VENTA = "venta"
    PROFORMA = "proforma"
    REMISION = "remision"


class TransactionStatus(str, enum.Enum):
    COMPLETADA = "completada"
    ANULADA = "anulada"


class Transaction(Base, TimestampMixin):
    """Documento transaccional: venta o compra. Para ventas, document_type distingue
    Venta/Proforma/Remision (regla de negocio de impacto en inventario/caja en Fase 2)."""

    __tablename__ = "transactions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    transaction_type: Mapped[TransactionType] = mapped_column(
        SAEnum(TransactionType, name="transaction_type_enum", native_enum=True), nullable=False
    )
    document_type: Mapped[SalesDocumentType | None] = mapped_column(
        SAEnum(SalesDocumentType, name="sales_document_type_enum", native_enum=True), nullable=True
    )
    status: Mapped[TransactionStatus] = mapped_column(
        SAEnum(TransactionStatus, name="transaction_status_enum", native_enum=True),
        default=TransactionStatus.COMPLETADA,
        nullable=False,
    )

    document_number: Mapped[str | None] = mapped_column(String(30), unique=True, nullable=True)

    customer_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("customers.id"), nullable=True)
    supplier_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("suppliers.id"), nullable=True)
    warehouse_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("warehouses.id"), nullable=False)
    cash_register_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cash_registers.id"), nullable=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)

    subtotal: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=0)
    discount: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=0)
    tax: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=0)
    total: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=0)

    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)

    customer: Mapped["Customer"] = relationship(back_populates="transactions")
    supplier: Mapped["Supplier"] = relationship(back_populates="transactions")
    warehouse: Mapped["Warehouse"] = relationship()
    cash_register: Mapped["CashRegister"] = relationship(back_populates="transactions")
    user: Mapped["User"] = relationship()

    items: Mapped[list["TransactionItem"]] = relationship(back_populates="transaction", cascade="all, delete-orphan")
    payments: Mapped[list["Payment"]] = relationship(back_populates="transaction", cascade="all, delete-orphan")

    def __repr__(self) -> str:
        return f"<Transaction {self.transaction_type.value} {self.document_type} total={self.total}>"


class TransactionItem(Base, TimestampMixin):
    """Detalle de linea de un Transaction (producto, cantidad, costo y precio unitario)."""

    __tablename__ = "transaction_items"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    transaction_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("transactions.id"), nullable=False)
    product_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=False)

    quantity: Mapped[Decimal] = mapped_column(QUANTITY, nullable=False)
    unit_cost: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=0)  # snapshot del CPP al momento de la venta
    unit_price: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=0)  # precio de venta o costo de compra
    discount: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=0)
    subtotal: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=0)

    transaction: Mapped["Transaction"] = relationship(back_populates="items")
    product: Mapped["Product"] = relationship()

    def __repr__(self) -> str:
        return f"<TransactionItem product={self.product_id} qty={self.quantity}>"


class PaymentMethod(str, enum.Enum):
    EFECTIVO = "efectivo"
    TRANSFERENCIA = "transferencia"
    TARJETA = "tarjeta"


class Payment(Base, TimestampMixin):
    """Pago aplicado a una Transaction. Permite pago mixto: varias filas de Payment
    con distintos metodos para una misma venta."""

    __tablename__ = "payments"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    transaction_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("transactions.id"), nullable=False)

    method: Mapped[PaymentMethod] = mapped_column(
        SAEnum(PaymentMethod, name="payment_method_enum", native_enum=True), nullable=False
    )
    amount: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    reference: Mapped[str | None] = mapped_column(String(100), nullable=True)  # nro de voucher/transferencia

    transaction: Mapped["Transaction"] = relationship(back_populates="payments")

    def __repr__(self) -> str:
        return f"<Payment {self.method.value} {self.amount}>"
