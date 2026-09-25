import re
from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuracion central de la aplicacion, cargada desde variables de entorno (.env).

    DATABASE_URL acepta cualquier variante del connection string de Postgres
    (postgres://, postgresql://, postgresql+asyncpg://, postgresql+psycopg2://).
    Esto permite usar directamente la variable que inyecta el plugin de Postgres
    de Railway (formato "postgresql://...") sin tener que transformarla a mano:
    el driver correcto (asyncpg para runtime, psycopg2 para Alembic) se deriva
    automaticamente en las properties de abajo.
    """

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    PROJECT_NAME: str = "Kepler - Sistema Integral de Gestion para Ferreteria"
    ENVIRONMENT: str = "development"

    DATABASE_URL: str = "postgresql://kepler_user:kepler_password@localhost:5432/kepler_ferreteria"

    SECRET_KEY: str = "change-this-secret-key-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480

    # Lista de origenes permitidos por CORS separados por coma (p.ej. la URL publica
    # del frontend en Railway). En desarrollo se permite cualquier origen.
    CORS_ORIGINS: str = ""

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def validate_database_url(cls, value: str) -> str:
        if not value or not value.strip() or "://" not in value:
            raise ValueError(
                "DATABASE_URL no esta configurada. "
                "En Railway asegurate de crear y vincular el plugin PostgreSQL "
                "y agregar la variable DATABASE_URL con la conexion."
            )
        return value.strip()

    @staticmethod
    def _with_driver(url: str, driver: str) -> str:
        base = url.split("://", 1)[-1]
        return f"postgresql+{driver}://{base}"

    @property
    def async_database_url(self) -> str:
        """Connection string async (asyncpg) usado por la app en tiempo de ejecucion."""
        return self._with_driver(self.DATABASE_URL, "asyncpg")

    @property
    def sync_database_url(self) -> str:
        """Connection string sincrono (psycopg2) usado solo por Alembic."""
        return self._with_driver(self.DATABASE_URL, "psycopg2")

    @property
    def cors_origins_list(self) -> list[str]:
        if self.ENVIRONMENT == "development":
            return ["*"]
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
