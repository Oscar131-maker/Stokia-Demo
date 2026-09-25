# Deployment en Railway

> ## Solucion rapida al error `Railpack could not determine how to build the app`
>
> Si ves en los Build Logs algo como `Script start.sh not found` o `Railpack could not determine how to build the app`, el servicio no tiene bien configurado el **Root Directory**.
>
> Cada servicio debe apuntar **exclusivamente** a su subcarpeta:
> - Backend → `Root Directory: backend`
> - Frontend → `Root Directory: frontend`
>
> No despliegues el repo completo como un unico servicio.

Este repo es un monorepo con dos servicios independientes (`backend/` y
`frontend/`) mas una base de datos PostgreSQL. En Railway cada uno se despliega
como un servicio separado dentro del mismo proyecto, cada uno apuntando a su
subcarpeta via **Root Directory**.

Repo: https://github.com/Oscar131-maker/Kepler-Demo

## Resumen de la arquitectura de deployment

```
Proyecto Railway "Kepler"
├── Postgres (plugin administrado)
├── kepler-backend   (Root Directory: backend/)  -> FastAPI, expone /api/v1 y /health
└── kepler-frontend  (Root Directory: frontend/) -> React (Vite build) servido por "serve"
```

Ambos servicios ya incluyen su propio `railway.json` con el build/start command
correcto, asi que Railway (Nixpacks) los detecta automaticamente. Los pasos de
abajo son solo para configurar variables de entorno y el orden de deployment.

## Paso 1 — Crear el proyecto y la base de datos

1. En [railway.app](https://railway.app), **New Project** → **Deploy from GitHub repo** → selecciona `Oscar131-maker/Kepler-Demo`.
2. Cuando te pida la carpeta raiz del primer servicio, ver Paso 2 (o crea el proyecto vacio primero y agrega servicios manualmente).
3. Dentro del proyecto, **New** → **Database** → **Add PostgreSQL**. Railway crea el plugin `Postgres` y expone automaticamente variables como `Postgres.DATABASE_URL`, `Postgres.PGHOST`, etc., referenciables desde otros servicios.

## Paso 2 — Servicio backend (FastAPI)

1. **New** → **GitHub Repo** → `Kepler-Demo` (si no se creo ya en el paso 1).
2. En **Settings** del servicio:
   - **Root Directory**: `backend`
   - Railway detectara `backend/railway.json` automaticamente (build con Nixpacks/Python, start command ya incluye migraciones).
3. En **Variables**, agrega:

   | Variable | Valor |
   |---|---|
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (referencia al plugin de Postgres del paso 1) |
   | `SECRET_KEY` | genera un valor aleatorio largo, p.ej. `openssl rand -hex 32` |
   | `ALGORITHM` | `HS256` |
   | `ACCESS_TOKEN_EXPIRE_MINUTES` | `480` |
   | `ENVIRONMENT` | `production` |
   | `KEPLER_ADMIN_PASSWORD` | una contrasena fuerte para el usuario `admin` inicial |
   | `CORS_ORIGINS` | (dejar vacio por ahora, se completa en el Paso 4) |

4. Deploy. El `startCommand` de `backend/railway.json` ejecuta automaticamente, en orden: `alembic upgrade head` (crea todas las tablas), `python -m app.seed` (crea los 5 roles + usuario `admin`) y luego levanta `uvicorn` en el puerto que Railway asigna (`$PORT`).
5. En **Settings → Networking**, genera un dominio publico (botón **Generate Domain**). Copia esa URL, por ejemplo `https://kepler-backend-production.up.railway.app`.
6. Verifica que responde: `https://<tu-backend>.up.railway.app/health` debe devolver `{"status":"ok","environment":"production"}`.

## Paso 3 — Servicio frontend (React)

1. **New** → **GitHub Repo** → `Kepler-Demo` otra vez (mismo repo, servicio nuevo).
2. En **Settings**:
   - **Root Directory**: `frontend`
3. En **Variables**, agrega **antes del primer build** (Vite incrusta las variables `VITE_*` en el bundle en tiempo de build, no de arranque):

   | Variable | Valor |
   |---|---|
   | `VITE_API_URL` | `https://<tu-backend>.up.railway.app/api/v1` (la URL del Paso 2, con `/api/v1` al final) |

4. Deploy. El `startCommand` de `frontend/railway.json` sirve la carpeta `dist/` generada por `npm run build` usando el paquete `serve` (con fallback SPA para las rutas de React Router).
5. Genera un dominio publico igual que en el Paso 2. Copia la URL, por ejemplo `https://kepler-frontend-production.up.railway.app`.

## Paso 4 — Cerrar el círculo de CORS

1. Vuelve al servicio **backend** → **Variables** → edita `CORS_ORIGINS` con la URL publica del frontend (sin slash final):
   ```
   CORS_ORIGINS=https://kepler-frontend-production.up.railway.app
   ```
2. Guardar dispara un redeploy automático del backend.

## Paso 5 — Verificación final

1. Abre la URL del frontend.
2. Inicia sesion con `admin` y la contrasena que pusiste en `KEPLER_ADMIN_PASSWORD` (o `ChangeMe123!` si no la definiste — **cambiala de inmediato** creando un nuevo usuario admin y desactivando este, ya que no hay endpoint de cambio de password todavia).
3. Opcional — poblar datos de ejemplo (bodega, productos, una venta) para que el dashboard no se vea vacio: en el servicio backend, abre una shell (**Settings → Deploy → View Logs** tiene un boton de shell, o usa `railway run` desde tu maquina con el proyecto linkeado) y corre:
   ```
   python -m app.seed_demo
   ```

## Notas y limitaciones conocidas

- El backend corre las migraciones (`alembic upgrade head`) en cada arranque. Es seguro (Alembic no reaplica migraciones ya ejecutadas) pero significa que un rollback de esquema requiere una migracion nueva, no basta con revertir el codigo.
- `python -m app.seed` tambien corre en cada arranque; es idempotente (no duplica roles ni el usuario admin si ya existen).
- Si cambias `VITE_API_URL`, Railway necesita **reconstruir** el frontend (no solo reiniciar) porque Vite incrusta la variable en el bundle estatico en tiempo de build.
- CORS usa `allow_credentials=False` porque la autenticacion es JWT por header `Authorization`, no por cookies — asi que no hay problema de seguridad al usar origenes explicitos.
- Para dominios propios (no `*.up.railway.app`), configuralos en **Settings → Networking → Custom Domain** de cada servicio y actualiza `CORS_ORIGINS` / `VITE_API_URL` de la misma forma.
