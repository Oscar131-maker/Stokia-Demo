from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuracion central de la aplicacion, cargada desde variables de entorno (.env)."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    PROJECT_NAME: str = "Kepler - Sistema Integral de Gestion para Ferreteria"
    ENVIRONMENT: str = "development"

    # Conexion asincrona (usada por la app en tiempo de ejecucion)
    DATABASE_URL: str = "postgresql+asyncpg://kepler_user:kepler_password@localhost:5432/kepler_ferreteria"
    # Conexion sincrona (usada solo por Alembic para generar/aplicar migraciones)
    DATABASE_URL_SYNC: str = "postgresql+psycopg2://kepler_user:kepler_password@localhost:5432/kepler_ferreteria"

    SECRET_KEY: str = "change-this-secret-key-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
