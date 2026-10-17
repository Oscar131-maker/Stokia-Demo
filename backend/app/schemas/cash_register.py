import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.transaction import CashMovementType, CashRegisterStatus
from app.schemas.user import UserRead


class CashRegisterOpen(BaseModel):
    opening_amount: Decimal = Field(ge=0)
    notes: str | None = None


class CashRegisterClose(BaseModel):
    """Arqueo de efectivo: el usuario cuenta el efectivo fisico (counted_amount).
    La diferencia (sobrante/faltante) se calcula automaticamente contra lo esperado."""

    counted_amount: Decimal = Field(ge=0)
    notes: str | None = None


class CashRegisterRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    status: CashRegisterStatus
    opened_by_id: uuid.UUID
    closed_by_id: uuid.UUID | None
    opening_amount: Decimal
    expected_amount: Decimal | None
    counted_amount: Decimal | None
    difference: Decimal | None
    opened_at: datetime
    closed_at: datetime | None
    notes: str | None


class CashMovementCreate(BaseModel):
    movement_type: CashMovementType
    amount: Decimal = Field(gt=0)
    concept: str = Field(max_length=255)


class CashMovementRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    cash_register_id: uuid.UUID
    movement_type: CashMovementType
    amount: Decimal
    concept: str
    created_at: datetime


class CashRegisterHistoryRead(CashRegisterRead):
    """Turno de caja enriquecido con los usuarios que lo abrieron/cerraron, para
    el historial de cierres y arqueos (requisito 3.7)."""

    opened_by: UserRead | None = None
    closed_by: UserRead | None = None
