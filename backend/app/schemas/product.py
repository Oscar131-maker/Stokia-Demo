import uuid
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class ProductCreate(BaseModel):
    code: str = Field(max_length=30)
    name: str = Field(max_length=200)
    category: str | None = None
    brand: str | None = None
    unit_of_measure: str = "UND"
    base_cost: Decimal = Decimal("0")


class ProductUpdate(BaseModel):
    name: str | None = None
    category: str | None = None
    brand: str | None = None
    unit_of_measure: str | None = None
    active: bool | None = None


class ProductRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    category: str | None
    brand: str | None
    unit_of_measure: str
    base_cost: Decimal
    active: bool


class PriceListCreate(BaseModel):
    name: str = Field(max_length=100)
    description: str | None = None


class PriceListRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str | None
    active: bool


class ProductPriceCreate(BaseModel):
    product_id: uuid.UUID
    price_list_id: uuid.UUID
    profit_margin_percent: Decimal = Decimal("0")
    fixed_price: Decimal | None = None


class ProductPriceUpdate(BaseModel):
    profit_margin_percent: Decimal | None = None
    fixed_price: Decimal | None = None
    reason: str | None = None


class ProductPriceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    price_list_id: uuid.UUID
    profit_margin_percent: Decimal
    fixed_price: Decimal | None
    final_price: Decimal
