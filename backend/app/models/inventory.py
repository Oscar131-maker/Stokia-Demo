import enum
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, ForeignKey, Numeric, String, UniqueConstraint, func
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import TimestampMixin

QUANTITY = Numeric(14, 4)
MONEY = Numeric(14, 4)


class Warehouse(Base, TimestampMixin):
    """Bodega/sucursal fisica donde se almacena inventario."""

    __tablename__ = "warehouses"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    inventory_items: Mapped[list["Inventory"]] = relationship(back_populates="warehouse")

    def __repr__(self) -> str:
        return f"<Warehouse {self.code} {self.name}>"


class Inventory(Base, TimestampMixin):
    """Relacion M:M entre Product y Warehouse: cuanta existencia de un producto hay en
    una bodega especifica. Es la 'fuente de verdad' del stock actual; toda alteracion
    DEBE ir acompanada de un registro en Kardex (ver logica en Fase 2, con bloqueo
    SELECT ... FOR UPDATE sobre esta fila para evitar race conditions de venta)."""

    __tablename__ = "inventory"
    __table_args__ = (UniqueConstraint("product_id", "warehouse_id", name="uq_inventory_product_warehouse"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    product_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=False)
    warehouse_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("warehouses.id"), nullable=False)

    quantity: Mapped[Decimal] = mapped_column(QUANTITY, nullable=False, default=0)
    min_stock: Mapped[Decimal] = mapped_column(QUANTITY, nullable=False, default=0)

    product: Mapped["Product"] = relationship()
    warehouse: Mapped["Warehouse"] = relationship(back_populates="inventory_items")
    movements: Mapped[list["Kardex"]] = relationship(back_populates="inventory", cascade="all, delete-orphan")

    @property
    def is_low_stock(self) -> bool:
        return self.quantity <= self.min_stock

    def __repr__(self) -> str:
        return f"<Inventory product={self.product_id} warehouse={self.warehouse_id} qty={self.quantity}>"


class MovementType(str, enum.Enum):
    """Tipos de movimiento de Kardex."""

    ENTRADA_COMPRA = "entrada_compra"
    SALIDA_VENTA = "salida_venta"
    AJUSTE_POSITIVO = "ajuste_positivo"
    AJUSTE_NEGATIVO = "ajuste_negativo"
    TRANSFERENCIA_ENTRADA = "transferencia_entrada"
    TRANSFERENCIA_SALIDA = "transferencia_salida"
    DEVOLUCION_CLIENTE = "devolucion_cliente"
    DEVOLUCION_PROVEEDOR = "devolucion_proveedor"


class Kardex(Base):
    """Registro INMUTABLE de cada movimiento de inventario. Nunca se actualiza ni se
    elimina una fila existente (solo INSERT); es el libro contable del stock y la
    fuente de verdad para el inventario valorizado. No hereda TimestampMixin a
    proposito: no existe 'updated_at' porque una fila de Kardex jamas se modifica."""

    __tablename__ = "kardex"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    inventory_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("inventory.id"), nullable=False)
    product_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=False)
    warehouse_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("warehouses.id"), nullable=False)

    movement_type: Mapped[MovementType] = mapped_column(
        SAEnum(MovementType, name="movement_type_enum", native_enum=True), nullable=False
    )
    quantity: Mapped[Decimal] = mapped_column(QUANTITY, nullable=False)  # siempre positivo; el signo lo da movement_type
    unit_cost: Mapped[Decimal] = mapped_column(MONEY, nullable=False)  # costo promedio ponderado al momento del movimiento
    balance_after: Mapped[Decimal] = mapped_column(QUANTITY, nullable=False)  # saldo resultante en esa bodega

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)

    # Referencia polimorfica al documento origen (Transaction de venta/compra, ajuste manual, etc.)
    reference_type: Mapped[str] = mapped_column(String(30), nullable=False)  # 'transaction' | 'ajuste_manual'
    reference_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    inventory: Mapped["Inventory"] = relationship(back_populates="movements")
    product: Mapped["Product"] = relationship()
    warehouse: Mapped["Warehouse"] = relationship()
    user: Mapped["User"] = relationship()

    def __repr__(self) -> str:
        return f"<Kardex {self.movement_type.value} qty={self.quantity} balance={self.balance_after}>"
