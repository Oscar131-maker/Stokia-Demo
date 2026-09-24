from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_roles
from app.models.actors import Supplier
from app.models.user import RoleName
from app.schemas.actors import SupplierCreate, SupplierRead

router = APIRouter(prefix="/suppliers", tags=["suppliers"])

_CAN_MANAGE = (RoleName.ADMINISTRADOR, RoleName.GERENCIA, RoleName.COMPRAS)


@router.get("", response_model=list[SupplierRead])
async def list_suppliers(
    q: str | None = None,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE)),
) -> list[Supplier]:
    stmt = select(Supplier).where(Supplier.active.is_(True))
    if q:
        like = f"%{q}%"
        stmt = stmt.where((Supplier.business_name.ilike(like)) | (Supplier.tax_id.ilike(like)))
    result = await db.execute(stmt.order_by(Supplier.business_name))
    return list(result.scalars().all())


@router.post("", response_model=SupplierRead, status_code=status.HTTP_201_CREATED)
async def create_supplier(
    payload: SupplierCreate,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE)),
) -> Supplier:
    existing = await db.execute(select(Supplier).where(Supplier.tax_id == payload.tax_id))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ya existe un proveedor con ese RUC/cedula")

    supplier = Supplier(**payload.model_dump())
    db.add(supplier)
    await db.commit()
    await db.refresh(supplier)
    return supplier
