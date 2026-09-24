from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import settings

app = FastAPI(title=settings.PROJECT_NAME)

# CORS abierto en desarrollo para permitir que el frontend React (Fase 3) consuma
# la API desde otro puerto. Restringir a dominios especificos en produccion.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if settings.ENVIRONMENT == "development" else [],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/health", tags=["health"])
async def health_check() -> dict[str, str]:
    """Endpoint simple de salud para verificar que la app y su configuracion cargan bien."""
    return {"status": "ok", "environment": settings.ENVIRONMENT}
