# Deployment en Railway (monolito)

Este repo se despliega como **un unico servicio**: el mismo contenedor corre el backend FastAPI y sirve el build de React desde el mismo puerto.

Repo: https://github.com/Oscar131-maker/Stokia-Demo

## Arquitectura

```
Proyecto Railway "Stokia"
├── Postgres (plugin administrado)
└── stokia-app (Docker monolito: backend + frontend en el mismo puerto)
```

- La API esta en `/api/v1` y `/health`.
- La aplicacion React se sirve desde `/` y las rutas de React Router funcionan por el fallback de `StaticFiles(html=True)`.
- **Root Directory**: `.` (deja el campo vacio o pon `.` para que Railway use la raiz del repo y el `railway.json` que esta ahi).

## Archivos clave

- `Dockerfile`: construye el frontend con Node, luego copia `dist/` dentro del contenedor Python y levanta FastAPI.
- `railway.json`: le dice a Railway que use Docker y expone el healthcheck en `/health`.
- `backend/app/main.py`: monta `dist/` como archivos estaticos si existe.

## Variables de entorno

En el servicio de Railway agrega:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (referencia al plugin de Postgres) |
| `SECRET_KEY` | genera un valor aleatorio largo, p.ej. `openssl rand -hex 32` |
| `ALGORITHM` | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `480` |
| `ENVIRONMENT` | `production` |
| `STOKIA_ADMIN_PASSWORD` | contrasena fuerte para el usuario `admin` inicial |

`CORS_ORIGINS` se puede dejar vacio: al estar frontend y backend en el mismo origen no hay llamadas CORS.

## Pasos

1. En [railway.app](https://railway.app), **New Project** → **Deploy from GitHub repo** → `Oscar131-maker/Stokia-Demo`.
2. Dentro del proyecto, **New** → **Database** → **Add PostgreSQL**.
3. **New** → **GitHub Repo** → mismo repo.
4. En **Settings** del servicio:
   - **Root Directory**: `.` (o dejar vacio)
   - Railway detectara `railway.json` y usara el `Dockerfile`.
5. Agrega las variables de entorno de la tabla.
6. Deploy. El Dockerfile ejecuta `alembic upgrade head` y `python -m app.seed` antes de levantar uvicorn.
7. Genera un dominio publico en **Settings → Networking**. La misma URL abre el frontend y la API.

## Verificacion

- Frontend: `https://<tu-dominio>.up.railway.app/`
- Backend: `https://<tu-dominio>.up.railway.app/health`

Inicia sesion con `admin` y la contrasena que pusiste en `STOKIA_ADMIN_PASSWORD` (o `ChangeMe123!` si no la definiste).
