import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_db, require_roles
from app.models.actors import Customer
from app.models.transaction import Transaction, TransactionItem, TransactionType
from app.models.user import RoleName, User
from app.schemas.actors import CustomerCreate, CustomerRead, CustomerUpdate
from app.schemas.transaction import CustomerSaleRead
from app.services.audit_service import log_action

router = APIRouter(prefix="/customers", tags=["customers"])

_CAN_MANAGE = (RoleName.ADMINISTRADOR, RoleName.GERENCIA, RoleName.CAJERO)


@router.get("", response_model=list[CustomerRead])
async def list_customers(
    q: str | None = None,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE)),
) -> list[Customer]:
    stmt = select(Customer).where(Customer.active.is_(True))
    if q:
        like = f"%{q}%"
        stmt = stmt.where((Customer.business_name.ilike(like)) | (Customer.tax_id.ilike(like)))
    result = await db.execute(stmt.order_by(Customer.business_name))
    return list(result.scalars().all())


@router.post("", response_model=CustomerRead, status_code=status.HTTP_201_CREATED)
async def create_customer(
    payload: CustomerCreate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE)),
) -> Customer:
    existing = await db.execute(select(Customer).where(Customer.tax_id == payload.tax_id))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ya existe un cliente con ese RUC/cedula")

    customer = Customer(**payload.model_dump())
    db.add(customer)
    await db.flush()
    await log_action(db, user_id=_current_user.id, action="crear", entity="customer", entity_id=customer.id, detail=customer.business_name)
    await db.commit()
    await db.refresh(customer)
    return customer


@router.get("/{customer_id}", response_model=CustomerRead)
async def get_customer(
    customer_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE)),
) -> Customer:
    customer = await db.get(Customer, customer_id)
    if customer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cliente no encontrado")
    return customer


@router.patch("/{customer_id}", response_model=CustomerRead)
async def update_customer(
    customer_id: uuid.UUID,
    payload: CustomerUpdate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE)),
) -> Customer:
    customer = await db.get(Customer, customer_id)
    if customer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cliente no encontrado")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(customer, field, value)
    await log_action(db, user_id=_current_user.id, action="actualizar", entity="customer", entity_id=customer.id, detail=customer.business_name)
    await db.commit()
    await db.refresh(customer)
    return customer


@router.delete("/{customer_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_customer(
    customer_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE)),
) -> None:
    customer = await db.get(Customer, customer_id)
    if customer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cliente no encontrado")
    customer.active = False
    await log_action(db, user_id=_current_user.id, action="eliminar", entity="customer", entity_id=customer.id, detail=customer.business_name)
    await db.commit()


@router.get("/{customer_id}/sales", response_model=list[CustomerSaleRead])
async def get_customer_sales(
    customer_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE)),
) -> list[Transaction]:
    """Historial de compras del cliente: productos, precios, bodega, fecha/hora."""
    customer = await db.get(Customer, customer_id)
    if customer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cliente no encontrado")

    stmt = (
        select(Transaction)
        .options(
            selectinload(Transaction.items).selectinload(TransactionItem.product),
            selectinload(Transaction.payments),
            selectinload(Transaction.warehouse),
        )
        .where(Transaction.customer_id == customer_id, Transaction.transaction_type == TransactionType.VENTA)
        .order_by(Transaction.created_at.desc())
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())
