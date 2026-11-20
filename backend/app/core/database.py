from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings

engine = create_async_engine(
    settings.async_database_url,
    echo=settings.ENVIRONMENT == "development",
    pool_pre_ping=True,
    # Pool acotado para minimizar RAM en Railway: cada conexion asyncpg abierta
    # cuesta memoria tanto en la app como en el Postgres administrado.
    # 3 base + 5 overflow cubre el trafico de una ferreteria sin holgura ociosa.
    pool_size=3,
    max_overflow=5,
    # Recicla conexiones viejas para no acumular conexiones zombies/idle.
    pool_recycle=300,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


class Base(DeclarativeBase):
    """Clase base declarativa para todos los modelos ORM."""

    pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependency de FastAPI que entrega una sesion de base de datos por request."""
    async with AsyncSessionLocal() as session:
        yield session
