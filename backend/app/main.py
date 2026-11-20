import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from starlette.types import Scope

from app.api.v1.router import api_router
from app.core.config import settings


class SPAStaticFiles(StaticFiles):
    """StaticFiles con fallback a index.html para rutas de React Router.

    `StaticFiles(html=True)` de Starlette solo sirve `index.html` para "/"
    o para directorios; para una ruta arbitraria del lado del cliente (p.ej.
    `/login` o `/pos` al recargar la pagina) devuelve 404 en vez del SPA.
    Esta subclase intercepta ese 404 y sirve `index.html`, dejando que React
    Router resuelva la ruta en el navegador.
    """

    async def get_response(self, path: str, scope: Scope):
        try:
            response = await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code != 404 or path.startswith("api/"):
                raise
            return await super().get_response("index.html", scope)
        # Los assets de Vite llevan hash de contenido en el nombre (index-Ab12.js):
        # es seguro cachearlos "para siempre" y evita re-descargar el bundle en
        # cada visita (ahorro directo de egress/bandwidth en Railway).
        if path.startswith("assets/"):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            # index.html y el resto del SPA nunca se cachean: un redeploy debe
            # propagarse inmediatamente.
            response.headers["Cache-Control"] = "no-cache"
        return response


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

# Comprime respuestas (HTML/JS/CSS/JSON): Railway cobra por egress, y el bundle
# del frontend baja ~70% en la red. compresslevel=6 equilibra CPU vs ratio.
app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=6)

app.include_router(api_router)


@app.get("/health", tags=["health"])
async def health_check() -> dict[str, str]:
    """Endpoint simple de salud para verificar que la app y su configuracion cargan bien."""
    return {"status": "ok", "environment": settings.ENVIRONMENT}


# Sirve el build de React (frontend) desde la misma aplicacion en produccion.
# Si el directorio dist/ existe, FastAPI lo monta como archivos estaticos.
# IMPORTANTE: este mount("/") debe registrarse DESPUES de todas las rutas de la
# API y del healthcheck, ya que Starlette hace matching de rutas en el orden en
# que se registran: un Mount en "/" coincide con cualquier path y, si se
# registrara antes, "secuestraria" rutas como /health o /api/v1/* devolviendo
# 404 en vez de dejar que la ruta especifica las responda (esto rompio el
# healthcheck de Railway, que depende de /health).
dist_dir = os.path.join(os.path.dirname(__file__), "..", "dist")
if os.path.isdir(dist_dir):
    app.mount("/", SPAStaticFiles(directory=dist_dir, html=True), name="static")
