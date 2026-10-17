import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, ForeignKey, Numeric, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import TimestampMixin

# Precision monetaria: NUNCA usar Float para dinero/costos/precios (ver Numeric/Decimal).
MONEY = Numeric(14, 4)
PERCENT = Numeric(7, 4)


class Product(Base, TimestampMixin):
    """Producto del catalogo. base_cost representa el Costo Promedio Ponderado (CPP)
    vigente, recalculado en cada recepcion de compra (ver flujo de Compras en Fase 2).
    NUNCA se sobreescribe ciegamente con el ultimo precio de compra."""

    __tablename__ = "products"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str | None] = mapped_column(String(100), nullable=True)
    brand: Mapped[str | None] = mapped_column(String(100), nullable=True)
    unit_of_measure: Mapped[str] = mapped_column(String(20), nullable=False, default="UND")
    base_cost: Mapped[Decimal] = mapped_column(MONEY, nullable=False, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    prices: Mapped[list["ProductPrice"]] = relationship(back_populates="product", cascade="all, delete-orphan")
    price_history: Mapped[list["PriceHistory"]] = relationship(back_populates="product", cascade="all, delete-orphan")

    def __repr__(self) -> str:
        return f"<Product {self.code} {self.name}>"


class PriceList(Base, TimestampMixin):
    """Lista de precios (ilimitadas). Ej: Publico general, Mayorista, Distribuidor, VIP."""

    __tablename__ = "price_lists"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(String(255), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    product_prices: Mapped[list["ProductPrice"]] = relationship(back_populates="price_list", cascade="all, delete-orphan")

    def __repr__(self) -> str:
        return f"<PriceList {self.name}>"


class ProductPrice(Base, TimestampMixin):
    """Asocia un Product a una PriceList. El precio final se calcula dinamicamente a
    partir del costo base del producto y el porcentaje de utilidad, salvo que se
    especifique un fixed_price (promocion/precio manual)."""

    __tablename__ = "product_prices"
    __table_args__ = (UniqueConstraint("product_id", "price_list_id", name="uq_product_price_list"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    product_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=False)
    price_list_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("price_lists.id"), nullable=False)

    profit_margin_percent: Mapped[Decimal] = mapped_column(PERCENT, nullable=False, default=0)
    fixed_price: Mapped[Decimal | None] = mapped_column(MONEY, nullable=True)

    product: Mapped["Product"] = relationship(back_populates="prices")
    price_list: Mapped["PriceList"] = relationship(back_populates="product_prices")

    @property
    def final_price(self) -> Decimal:
        """Precio final dinamico. SI fixed_price esta definido (promocion/override) se
        usa tal cual; en caso contrario se recalcula: costo_base * (1 + margen/100)."""
        if self.fixed_price is not None:
            return self.fixed_price
        margin_factor = Decimal("1") + (self.profit_margin_percent / Decimal("100"))
        return (self.product.base_cost * margin_factor).quantize(Decimal("0.0001"))

    def __repr__(self) -> str:
        return f"<ProductPrice product={self.product_id} list={self.price_list_id}>"


class PriceHistory(Base, TimestampMixin):
    """Historial inmutable de modificaciones de precio/costo para trazabilidad
    (requisito 3.2: 'Historial de modificaciones para mayor trazabilidad')."""

    __tablename__ = "price_history"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    product_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=False)
    price_list_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("price_lists.id"), nullable=True)
    changed_by_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)

    field_changed: Mapped[str] = mapped_column(String(50), nullable=False)  # base_cost | profit_margin_percent | fixed_price
    previous_value: Mapped[Decimal | None] = mapped_column(MONEY, nullable=True)
    new_value: Mapped[Decimal | None] = mapped_column(MONEY, nullable=True)
    reason: Mapped[str | None] = mapped_column(String(255), nullable=True)

    product: Mapped["Product"] = relationship(back_populates="price_history")
    changed_by: Mapped["User"] = relationship()

    def __repr__(self) -> str:
        return f"<PriceHistory product={self.product_id} {self.field_changed}: {self.previous_value} -> {self.new_value}>"


class CustomerSpecialPrice(Base, TimestampMixin):
    """Precio especial negociado para un cliente puntual, independiente de las listas
    de precios generales (requisito 3.2: 'Precio especial por cliente')."""

    __tablename__ = "customer_special_prices"
    __table_args__ = (UniqueConstraint("product_id", "customer_id", name="uq_customer_special_price"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    product_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=False)
    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("customers.id"), nullable=False)
    fixed_price: Mapped[Decimal] = mapped_column(MONEY, nullable=False)
    valid_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    product: Mapped["Product"] = relationship()
    customer: Mapped["Customer"] = relationship(back_populates="special_prices")
