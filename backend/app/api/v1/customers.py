from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_roles
from app.models.actors import Customer
from app.models.user import RoleName
from app.schemas.actors import CustomerCreate, CustomerRead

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
    _current_user=Depends(require_roles(*_CAN_MANAGE)),
) -> Customer:
    existing = await db.execute(select(Customer).where(Customer.tax_id == payload.tax_id))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ya existe un cliente con ese RUC/cedula")

    customer = Customer(**payload.model_dump())
    db.add(customer)
    await db.commit()
    await db.refresh(customer)
    return customer
