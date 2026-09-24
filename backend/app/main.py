from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import settings

app = FastAPI(title=settings.PROJECT_NAME)

# CORS abierto en desarrollo para permitir que el frontend React consuma la API
# desde otro puerto. En produccion se restringe a los origenes configurados en
# CORS_ORIGINS (p.ej. la URL publica del frontend en Railway). No se usan cookies
# de sesion (la autenticacion es JWT via header Authorization), por lo que
# allow_credentials=False es seguro incluso con wildcard en desarrollo.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/health", tags=["health"])
async def health_check() -> dict[str, str]:
    """Endpoint simple de salud para verificar que la app y su configuracion cargan bien."""
    return {"status": "ok", "environment": settings.ENVIRONMENT}
