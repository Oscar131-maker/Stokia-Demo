import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_roles
from app.models.product import PriceList
from app.models.user import RoleName, User
from app.schemas.product import PriceListCreate, PriceListRead
from app.services.audit_service import log_action

router = APIRouter(prefix="/price-lists", tags=["price-lists"])

_CAN_MANAGE_CATALOG = (RoleName.ADMINISTRADOR, RoleName.GERENCIA)


@router.get("", response_model=list[PriceListRead])
async def list_price_lists(db: AsyncSession = Depends(get_db)) -> list[PriceList]:
    result = await db.execute(select(PriceList).where(PriceList.active.is_(True)))
    return list(result.scalars().all())


@router.post("", response_model=PriceListRead, status_code=status.HTTP_201_CREATED)
async def create_price_list(
    payload: PriceListCreate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE_CATALOG)),
) -> PriceList:
    existing = await db.execute(select(PriceList).where(PriceList.name == payload.name))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ya existe una lista de precios con ese nombre")

    price_list = PriceList(**payload.model_dump())
    db.add(price_list)
    await db.flush()
    await log_action(db, user_id=_current_user.id, action="crear", entity="price_list", entity_id=price_list.id, detail=price_list.name)
    await db.commit()
    await db.refresh(price_list)
    return price_list
