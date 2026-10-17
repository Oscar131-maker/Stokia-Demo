import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_roles
from app.models.category import Category
from app.models.user import RoleName, User
from app.schemas.category import CategoryCreate, CategoryRead, CategoryUpdate
from app.services.audit_service import log_action

router = APIRouter(prefix="/categories", tags=["categories"])

_CAN_MANAGE = (RoleName.ADMINISTRADOR, RoleName.GERENCIA)


async def _get_category_or_404(db: AsyncSession, category_id: uuid.UUID) -> Category:
    category = await db.get(Category, category_id)
    if category is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Categoria no encontrada")
    return category


@router.get("", response_model=list[CategoryRead])
async def list_categories(
    active_only: bool = True,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE, RoleName.CAJERO, RoleName.BODEGA, RoleName.COMPRAS)),
) -> list[Category]:
    stmt = select(Category)
    if active_only:
        stmt = stmt.where(Category.active.is_(True))
    result = await db.execute(stmt.order_by(Category.name))
    return list(result.scalars().all())


@router.post("", response_model=CategoryRead, status_code=status.HTTP_201_CREATED)
async def create_category(
    payload: CategoryCreate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE)),
) -> Category:
    existing = await db.execute(select(Category).where(Category.name == payload.name))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ya existe una categoria con ese nombre")

    category = Category(**payload.model_dump())
    db.add(category)
    await db.flush()
    await log_action(db, user_id=_current_user.id, action="crear", entity="category", entity_id=category.id, detail=category.name)
    await db.commit()
    await db.refresh(category)
    return category


@router.patch("/{category_id}", response_model=CategoryRead)
async def update_category(
    category_id: uuid.UUID,
    payload: CategoryUpdate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE)),
) -> Category:
    category = await _get_category_or_404(db, category_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(category, field, value)
    await log_action(db, user_id=_current_user.id, action="actualizar", entity="category", entity_id=category.id, detail=category.name)
    await db.commit()
    await db.refresh(category)
    return category


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_category(
    category_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE)),
) -> None:
    category = await _get_category_or_404(db, category_id)
    category.active = False
    await log_action(db, user_id=_current_user.id, action="eliminar", entity="category", entity_id=category.id, detail=category.name)
    await db.commit()
