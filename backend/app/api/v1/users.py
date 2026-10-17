from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_db, require_roles
from app.core.security import hash_password
from app.models.user import Role, RoleName, User
from app.schemas.user import RoleRead, UserCreate, UserRead
from app.services.audit_service import log_action

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/roles", response_model=list[RoleRead])
async def list_roles(
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(RoleName.ADMINISTRADOR)),
) -> list[Role]:
    result = await db.execute(select(Role))
    return list(result.scalars().all())


@router.post("", response_model=UserRead, status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: UserCreate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(RoleName.ADMINISTRADOR)),
) -> User:
    """Solo administradores pueden crear usuarios (requisito 3.9: control de acceso por modulo)."""
    result = await db.execute(select(Role).where(Role.name == payload.role_name))
    role = result.scalar_one_or_none()
    if role is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"El rol {payload.role_name} no existe")

    existing = await db.execute(select(User).where(User.username == payload.username))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="El nombre de usuario ya existe")

    user = User(
        username=payload.username,
        email=payload.email,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        role_id=role.id,
    )
    db.add(user)
    await db.flush()
    await log_action(db, user_id=_current_user.id, action="crear", entity="user", entity_id=user.id, detail=f"{user.username} ({user.full_name})")
    await db.commit()

    result = await db.execute(select(User).options(selectinload(User.role)).where(User.id == user.id))
    return result.scalar_one()


@router.get("", response_model=list[UserRead])
async def list_users(
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(RoleName.ADMINISTRADOR, RoleName.GERENCIA)),
) -> list[User]:
    result = await db.execute(select(User).options(selectinload(User.role)))
    return list(result.scalars().all())
