import enum
import uuid

from sqlalchemy import Boolean, String
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import TimestampMixin


class CustomerType(str, enum.Enum):
    GENERAL = "general"
    MAYORISTA = "mayorista"
    DISTRIBUIDOR = "distribuidor"
    CREDITO = "credito"


class Customer(Base, TimestampMixin):
    """Cliente. Historial comercial disponible via relationship a Transaction."""

    __tablename__ = "customers"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    business_name: Mapped[str] = mapped_column(String(200), nullable=False)  # Nombre o razon social
    tax_id: Mapped[str] = mapped_column(String(20), unique=True, nullable=False, index=True)  # RUC/cedula
    contact_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    email: Mapped[str | None] = mapped_column(String(120), nullable=True)
    address: Mapped[str | None] = mapped_column(String(255), nullable=True)

    customer_type: Mapped[CustomerType] = mapped_column(
        SAEnum(CustomerType, name="customer_type_enum", native_enum=True),
        default=CustomerType.GENERAL,
        nullable=False,
    )
    credit_terms_days: Mapped[int] = mapped_column(default=0, nullable=False)  # 0 = contado
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    special_prices: Mapped[list["CustomerSpecialPrice"]] = relationship(
        back_populates="customer", cascade="all, delete-orphan"
    )
    transactions: Mapped[list["Transaction"]] = relationship(back_populates="customer")

    def __repr__(self) -> str:
        return f"<Customer {self.business_name} ({self.tax_id})>"


class Supplier(Base, TimestampMixin):
    """Proveedor. Historial de compras disponible via relationship a Transaction."""

    __tablename__ = "suppliers"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    business_name: Mapped[str] = mapped_column(String(200), nullable=False)
    tax_id: Mapped[str] = mapped_column(String(20), unique=True, nullable=False, index=True)
    contact_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    email: Mapped[str | None] = mapped_column(String(120), nullable=True)
    address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    transactions: Mapped[list["Transaction"]] = relationship(back_populates="supplier")

    def __repr__(self) -> str:
        return f"<Supplier {self.business_name} ({self.tax_id})>"
