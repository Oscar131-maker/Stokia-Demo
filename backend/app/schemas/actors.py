import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.actors import CustomerType


class CustomerCreate(BaseModel):
    business_name: str = Field(max_length=200)
    tax_id: str = Field(max_length=20)
    contact_name: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    address: str | None = None
    customer_type: CustomerType = CustomerType.GENERAL
    credit_terms_days: int = 0


class CustomerRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    business_name: str
    tax_id: str
    contact_name: str | None
    phone: str | None
    email: EmailStr | None
    address: str | None
    customer_type: CustomerType
    credit_terms_days: int
    active: bool


class CustomerUpdate(BaseModel):
    business_name: str | None = Field(default=None, max_length=200)
    tax_id: str | None = Field(default=None, max_length=20)
    contact_name: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    address: str | None = None
    customer_type: CustomerType | None = None
    credit_terms_days: int | None = None
    active: bool | None = None


class SupplierCreate(BaseModel):
    business_name: str = Field(max_length=200)
    tax_id: str = Field(max_length=20)
    contact_name: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    address: str | None = None


class SupplierRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    business_name: str
    tax_id: str
    contact_name: str | None
    phone: str | None
    email: EmailStr | None
    address: str | None
    active: bool


class SupplierUpdate(BaseModel):
    business_name: str | None = Field(default=None, max_length=200)
    tax_id: str | None = Field(default=None, max_length=20)
    contact_name: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    address: str | None = None
    active: bool | None = None


class SupplierCostRow(BaseModel):
    """Fila del comparativo de costos por proveedor (requisito 3.4)."""

    supplier_id: uuid.UUID
    supplier_name: str
    last_cost: Decimal | None
    avg_cost: Decimal | None
    min_cost: Decimal | None
    total_quantity: Decimal
    last_purchase_at: datetime | None
