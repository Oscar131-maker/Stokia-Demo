import enum
import uuid

from sqlalchemy import Boolean, ForeignKey, String
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import TimestampMixin


class RoleName(str, enum.Enum):
    """Roles estrictos del sistema. Controlan el acceso por modulo y nivel de permiso."""

    ADMINISTRADOR = "administrador"
    GERENCIA = "gerencia"
    CAJERO = "cajero"
    BODEGA = "bodega"
    COMPRAS = "compras"


class Role(Base, TimestampMixin):
    """Rol de acceso. Tabla propia (en lugar de un enum plano) para permitir a futuro
    permisos granulares por modulo sin migrar el esquema de usuarios."""

    __tablename__ = "roles"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[RoleName] = mapped_column(
        SAEnum(RoleName, name="role_name_enum", native_enum=True),
        unique=True,
        nullable=False,
    )
    description: Mapped[str | None] = mapped_column(String(255), nullable=True)

    users: Mapped[list["User"]] = relationship(back_populates="role")

    def __repr__(self) -> str:
        return f"<Role {self.name.value}>"


class User(Base, TimestampMixin):
    """Usuario del sistema. Cada usuario tiene exactamente un rol que determina sus permisos."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username: Mapped[str] = mapped_column(String(50), unique=True, nullable=False, index=True)
    email: Mapped[str | None] = mapped_column(String(120), unique=True, nullable=True)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    role_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("roles.id"), nullable=False)
    # lazy="selectin": UserRead siempre serializa `role`. Sin carga eager, cualquier
    # endpoint que devuelva usuarios anidados (historial de caja/ventas, auditoria,
    # kardex, price-history) dispararia un lazy-load fuera del contexto async
    # (MissingGreenlet -> 500). selectin lo resuelve en lote, sin lazy-load.
    role: Mapped["Role"] = relationship(back_populates="users", lazy="selectin")

    def __repr__(self) -> str:
        return f"<User {self.username} ({self.role.name if self.role else '?'})>"
