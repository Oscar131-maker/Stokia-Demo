import uuid

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.user import RoleName


class RoleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: RoleName
    description: str | None = None


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    email: EmailStr | None = None
    full_name: str
    password: str = Field(min_length=6)
    role_name: RoleName


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    username: str
    email: EmailStr | None
    full_name: str
    is_active: bool
    role: RoleRead
