# Stokia — Sistema Integral de Gestión para Ferretería

Monorepo: `backend/` (Python + FastAPI + SQLAlchemy 2.0 async + PostgreSQL) y `frontend/` (React + Vite + Tailwind v4).

Repo: https://github.com/Oscar131-maker/Stokia-Demo — guía de deployment en Railway: [`RAILWAY.md`](./RAILWAY.md).

## Estado del proyecto

- **Fase 1 — Arquitectura de Base de Datos: COMPLETA.** Modelos SQLAlchemy 2.0 (async) creados y migración inicial de Alembic generada, aplicada y verificada (upgrade/downgrade reversible) contra un PostgreSQL 16 real (via Docker temporal).
- **Fase 2 — Lógica de negocio: COMPLETA.** Endpoints FastAPI (auth JWT, usuarios/roles, catálogo, precios, bodegas/inventario, clientes, proveedores, caja, ventas, compras, reportes) implementados y probados end-to-end contra Postgres real, incluyendo una prueba de concurrencia real con 20 ventas simultáneas sobre un stock de 10 unidades (ver detalle abajo).
- **Fase 3 — Frontend React: COMPLETA.** Dashboard gerencial, POS y módulo de Caja construidos con React + Vite + Tailwind v4, consumiendo la API real. Identidad visual propia (ver sección de diseño).
- **Preparado para deployment en Railway** (backend + frontend como servicios separados + Postgres administrado). Ver [`RAILWAY.md`](./RAILWAY.md).

## Backend — setup local

```powershell
cd backend
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env   # y ajustar DATABASE_URL con tus credenciales reales de Postgres
.\venv\Scripts\python.exe -m alembic upgrade head
.\venv\Scripts\python.exe -m app.seed         # crea los 5 roles + usuario admin
.\venv\Scripts\python.exe -m app.seed_demo    # opcional: datos de ejemplo (bodega, productos, una venta)
.\venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

- Gestor de dependencias: **pip + venv** (requirements.txt).
- ORM: SQLAlchemy 2.0 estilo `Mapped`/`mapped_column`, motor **async** (`asyncpg`) para runtime; Alembic usa una conexión **sync** (`psycopg2`) derivada automáticamente.
- Todo el dinero, costos, precios y cantidades usa `Numeric`/`Decimal` (nunca `Float`) para evitar errores de redondeo.
- **`DATABASE_URL` es una única variable** que acepta cualquier variante (`postgres://`, `postgresql://`, `postgresql+asyncpg://`, `postgresql+psycopg2://`); `Settings.async_database_url` / `Settings.sync_database_url` derivan el driver correcto para cada uso. Esto permite usar directamente la variable que inyecta el plugin de Postgres de Railway sin transformarla a mano.
- `CORS_ORIGINS` (coma-separado) controla los orígenes permitidos en producción; en `ENVIRONMENT=development` se permite cualquier origen.

## Frontend — setup local

```powershell
cd frontend
npm install
npm run dev   # http://localhost:5173, con proxy /api -> http://127.0.0.1:8000 (ver vite.config.ts)
```

- Stack: Vite + React 19 + TypeScript + Tailwind CSS v4 (via `@tailwindcss/vite`, sin `tailwind.config.js`, tokens en `src/index.css` con `@theme`) + React Router + TanStack Query + Zustand + Axios.
- Identidad visual pensada para el rubro (no plantilla SaaS genérica): paleta cálida tipo papel/concreto (`canvas`) con acento naranja de seguridad industrial (`accent`) y una barra lateral tipo estructura metálica (`steel`); tipografía `Poppins` como unica familia tipografica del proyecto (encabezados, cuerpo y codigos/cantidades/precios). Elemento firma: los códigos de producto se muestran como una "etiqueta colgante" perforada (`.sku-tag` en `src/index.css`), evocando las etiquetas de precio físicas de una ferretería.
- En producción, `VITE_API_URL` (variable de build) define la URL absoluta del backend; en desarrollo se usa el proxy de Vite hacia `/api/v1`.

## Decisiones de arquitectura relevantes (Fase 1)

- **Role** es una tabla propia (no un enum plano en `User`) para poder agregar permisos granulares por módulo más adelante sin migrar el esquema. Los 5 roles del enunciado (`administrador`, `gerencia`, `cajero`, `bodega`, `compras`) están definidos como un enum nativo de PostgreSQL (`RoleName`).
- **Product.base_cost** representa el **Costo Promedio Ponderado (CPP)** vigente. La Fase 2 debe recalcularlo en cada recepción de compra, nunca sobreescribirlo ciegamente con el último precio de compra (ver comentario en `app/models/product.py`).
- **ProductPrice.final_price** es una property calculada dinámicamente (`costo_base * (1 + margen/100)`), salvo que exista `fixed_price` (override manual/promoción). `PriceHistory` guarda trazabilidad de cambios de costo/margen/precio.
- **Inventory** es la relación M:M Product↔Warehouse con la existencia actual + `min_stock` (para alertas de stock bajo, evaluadas por bodega).
- **Kardex** es **inmutable por diseño**: no hereda el mixin de `updated_at`, solo tiene `created_at`. Solo se debe hacer `INSERT`, nunca `UPDATE`/`DELETE`. Es la fuente de verdad para el inventario valorizado.
- **Transaction** modela tanto ventas como compras (`TransactionType`). Para ventas, `document_type` distingue `Venta` / `Proforma` / `Remision` (regla de negocio de impacto en inventario/caja a implementar en Fase 2).
- **Payment** permite pago mixto: múltiples filas de `Payment` (efectivo/transferencia/tarjeta) por cada `Transaction`.
- Reglas de concurrencia (Fase 2, aún no implementadas): las ventas deben tomar `SELECT ... FOR UPDATE` sobre la fila de `Inventory` correspondiente dentro de una transacción atómica antes de deducir existencias, para evitar condiciones de carrera con múltiples cajeros vendiendo el mismo producto simultáneamente.

## Verificación de la Fase 1 (cómo se probó)

Se levantó un PostgreSQL 16 temporal vía Docker, se generó la migración con `alembic revision --autogenerate`, se aplicó (`upgrade head`), se verificó el ciclo completo `upgrade → downgrade → upgrade` (los enums nativos de Postgres requieren `DROP TYPE` explícito en el `downgrade`, ya agregado en la migración), y se corrió un script de humo insertando datos reales en cascada (Role → User → Product → PriceList → ProductPrice → Warehouse → Inventory → Kardex → Customer), confirmando que `ProductPrice.final_price` calcula correctamente el precio dinámico basado en costo + margen.

Para repetir esta verificación en un entorno nuevo:
```powershell
docker run -d --name stokia_pg_tmp -e POSTGRES_USER=stokia_user -e POSTGRES_PASSWORD=stokia_password -e POSTGRES_DB=stokia_ferreteria -p 55432:5432 postgres:16-alpine
# ajustar .env para apuntar a localhost:55432
.\venv\Scripts\python.exe -m alembic upgrade head
```

## Fase 2 — Lógica de negocio (endpoints FastAPI)

### Estructura añadida
- `app/core/security.py` — hashing de password (passlib+bcrypt) y JWT (python-jose).
- `app/core/alerts.py` — punto único para alertas asíncronas de stock bajo (hoy vía logging; reemplazable por websocket/email sin tocar la lógica de negocio).
- `app/api/deps.py` — `get_current_user` y `require_roles(...)` (control de acceso por rol/módulo, requisito 3.9).
- `app/services/inventory_service.py` — `get_locked_inventory` usa `SELECT ... FOR UPDATE` sobre la fila de `Inventory` antes de deducir/incrementar stock; `deduct_stock`/`increase_stock` siempre registran Kardex.
- `app/services/cash_service.py` — apertura/cierre de caja, movimientos manuales, cálculo de `expected_amount` y `difference` en el arqueo.
- `app/services/sales_service.py` — flujo completo de Venta/Proforma/Remisión (`create_sale`), siguiendo la lógica condicional exacta del brief.
- `app/services/purchase_service.py` — recepción de compra con recálculo de **Costo Promedio Ponderado** (`_update_weighted_average_cost`), nunca sobreescribe el costo con el último precio pagado.
- `app/api/v1/*.py` — endpoints REST (auth, users, products, price_lists, warehouses, customers, suppliers, cash_registers, sales, purchases, reports).
- `app/seed.py` — crea los 5 roles y un usuario `admin` inicial (`python -m app.seed`).

### Cómo se verificó (contra Postgres + servidor uvicorn reales, no mocks)
1. Se sembraron roles + usuario admin, se creó un usuario cajero vía API (protegido por rol).
2. Se probó el flujo de compras dos veces seguidas y se confirmó el cálculo de CPP: costo 10.00 (100 uds) → segunda compra de 50 uds a 16.00 → costo recalculado a **12.00** exacto (fórmula de promedio ponderado).
3. Se confirmó que una venta se **rechaza con 400** si no hay caja abierta, y que una Proforma **no** altera el inventario aunque pida cantidades enormes.
4. Se probó una venta con **pago mixto** (efectivo + tarjeta) y el cierre de caja con arqueo, verificando que `expected_amount`, `counted_amount` y `difference` se calculan correctamente.
5. Se probó que una venta que excede el stock disponible se rechaza (400) y el inventario queda intacto (rollback atómico real, no solo en teoría).
6. **Prueba de concurrencia real**: con un producto a exactamente 10 unidades de stock, se dispararon 20 solicitudes de venta simultáneas (1 unidad c/u) contra el servidor corriendo. Resultado: exactamente **10 exitosas y 10 rechazadas por stock insuficiente**, inventario final en **0** (nunca negativo) — confirma que el `SELECT ... FOR UPDATE` en `get_locked_inventory` previene la sobreventa descrita en el brief.
7. Se verificó el endpoint de dashboard (`/api/v1/reports/dashboard`) agregando ventas del día/mes e inventario valorizado correctamente.

### Pendiente para iteraciones futuras (fuera del alcance mínimo de Fase 2)
- Refrescar tokens / logout, recuperación de contraseña.
- Reportes detallados filtrables por usuario/producto/categoría/período (hoy solo existe el dashboard agregado).
- Notificaciones de stock bajo por canal real (hoy solo logging).
- Anulación de transacciones (`TransactionStatus.ANULADA`) con reversión de inventario/caja.

## Fase 3 — Frontend (React + Vite + Tailwind)

### Estructura añadida
- `frontend/src/index.css` — tokens de diseño Tailwind v4 (`@theme`: colores, tipografía) y el componente `.sku-tag` (elemento firma).
- `frontend/src/store/auth.ts` — sesión JWT persistida en `localStorage` (Zustand).
- `frontend/src/store/cart.ts` — estado del carrito del POS (líneas, bodega, cliente).
- `frontend/src/api/*.ts` — un módulo por dominio (auth, catalog, inventory, cash, sales, reports) sobre un `apiClient` de Axios con interceptor JWT y logout automático en 401.
- `frontend/src/components/Layout.tsx` — shell con sidebar por rol (oculta módulos según `user.role.name`) e indicador de caja abierta/cerrada en vivo.
- `frontend/src/pages/{Dashboard,Pos,Cash,Inventory,Customers,Suppliers,Login}.tsx` — las pantallas pedidas en la Fase 3 (Dashboard gerencial, POS, Caja) más pantallas de apoyo para catálogo/actores.

### Cómo se verificó
- `npm run build` (tsc + vite build) sin errores de tipos.
- Backend + frontend corriendo juntos localmente contra Postgres real (Docker temporal) con datos de demo (`app/seed_demo.py`): login, navegación por rol, dashboard con KPIs reales, y flujo de venta end-to-end desde la UI.

### Pendiente para iteraciones futuras
- CRUD completo de productos/listas de precio desde la UI (hoy solo backend + búsqueda en POS).
- Reportes filtrables detallados en el frontend (el backend solo expone el dashboard agregado, ver Fase 2).
- Listado histórico de movimientos de caja (el backend no expone un GET de movimientos, la UI solo muestra los de la sesión actual).

## Deployment (Railway)

Ver guía completa en [`RAILWAY.md`](./RAILWAY.md). Resumen de los cambios que se hicieron al código para soportarlo:
- `backend/app/core/config.py`: `DATABASE_URL` ahora es una única variable de la que se derivan `async_database_url` (asyncpg, runtime) y `sync_database_url` (psycopg2, Alembic) — compatible directo con la variable que inyecta el plugin de Postgres de Railway.
- `backend/app/main.py`: CORS ahora usa `settings.cors_origins_list` (poblado por la variable `CORS_ORIGINS`, coma-separada) en vez de bloquear todo en producción.
- `backend/.python-version`: fija la versión de Python para entornos locales (el `Dockerfile` usa `python:3.13-slim` explícitamente, independiente de este archivo).
- `frontend/src/api/client.ts`: `baseURL` usa `VITE_API_URL` si está definida (build de producción), o el proxy de Vite (`/api/v1`) en desarrollo.
- Nota: `backend/railway.json` y `frontend/railway.json` (de una arquitectura anterior de dos servicios) se eliminaron — el único `railway.json` vigente es el de la raíz del repo, usado por el servicio monolito.

### Bug de deployment resuelto: `/health` devolvía 404 y Railway nunca marcaba el deploy como exitoso

En `backend/app/main.py`, `app.mount("/", StaticFiles(...))` se registraba **antes** que la ruta `@app.get("/health")`. Starlette hace matching de rutas en el orden en que se registran, y un `Mount("/")` coincide con *cualquier* path — así que interceptaba `/health` (y cualquier `/api/v1/...` no registrado) antes de llegar a la ruta específica, devolviendo siempre 404. Railway usa `/health` como `healthcheckPath` (ver `railway.json` en la raíz), así que el contenedor arrancaba bien pero el deploy se marcaba como fallido indefinidamente.

Fix: la ruta `/health` (y en general cualquier ruta de la API) debe registrarse **antes** de `app.mount("/", ...)`. Además, `StaticFiles(html=True)` de Starlette *no* hace fallback a `index.html` para rutas arbitrarias de React Router (solo para `/` y directorios) — se agregó una subclase `SPAStaticFiles` que captura el `HTTPException(404)` de `StaticFiles.get_response` y sirve `index.html` como fallback, excluyendo paths que empiezan con `api/` para no enmascarar errores reales de la API.

**Cómo se verificó** (sin depender de los logs de Railway, que resultaron confusos — ver nota abajo): se reprodujo el build y arranque completo con Docker local (`docker build -f Dockerfile .` desde la raíz del repo) contra un Postgres real (`postgres:16-alpine` temporal), confirmando `/health` → 200, `/` → 200, rutas de React Router (`/login`, `/pos`) → 200, `/api/v1/auth/login` con credenciales reales → 200 con JWT válido, y `/api/v1/<ruta-inexistente>` → 404 (no enmascarado por el fallback SPA).

**Nota sobre logs de Railway**: en la UI de Railway, cada servicio (Postgres, la app) tiene sus propios logs — es fácil confundirse y mirar los logs del plugin de Postgres (arranque de `initdb`, generación de certificados SSL con `openssl`, etc., que Railway etiqueta como `[error]` aunque sean informativos) pensando que son los de la app. Si un deploy falla, siempre verificar los logs del servicio correcto (la tarjeta con el nombre del repo/app, no la tarjeta "Postgres"), y ante la duda, reproducir el build+arranque con Docker local contra un Postgres temporal es más confiable que interpretar los logs de Railway.
