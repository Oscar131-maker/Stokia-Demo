import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class AuditLog(Base):
    """Bitacora inmutable de acciones del sistema (requisito 3.9: 'Trazabilidad
    de acciones dentro del sistema'). Como Kardex y PriceHistory, solo se hace
    INSERT: una fila de auditoria jamas se edita ni se elimina.

    `entity` identifica el tipo de objeto afectado ('product', 'customer',
    'transaction', 'cash_register', ...) y `entity_id` su identificador. Como las
    entidades tienen IDs heterogeneos se guarda como texto, sin FK, para no
    acoplar la bitacora al esquema del resto de tablas."""

    __tablename__ = "audit_log"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)

    action: Mapped[str] = mapped_column(String(30), nullable=False)  # 'crear' | 'actualizar' | 'eliminar' | 'anular' | 'abrir' | 'cerrar'
    entity: Mapped[str] = mapped_column(String(50), nullable=False)
    entity_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    detail: Mapped[str | None] = mapped_column(String(255), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped["User"] = relationship()

    def __repr__(self) -> str:
        return f"<AuditLog {self.action} {self.entity} by={self.user_id}>"
