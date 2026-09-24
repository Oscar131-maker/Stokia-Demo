# Kepler — Sistema Integral de Gestión para Ferretería

Monorepo: `backend/` (Python 3.13 + FastAPI + SQLAlchemy 2.0 async + PostgreSQL) y `frontend/` (React + Tailwind, aún por construir).

## Estado del proyecto

- **Fase 1 — Arquitectura de Base de Datos: COMPLETA.** Modelos SQLAlchemy 2.0 (async) creados y migración inicial de Alembic generada, aplicada y verificada (upgrade/downgrade reversible) contra un PostgreSQL 16 real (via Docker temporal).
- **Fase 2 — Lógica de negocio: COMPLETA.** Endpoints FastAPI (auth JWT, usuarios/roles, catálogo, precios, bodegas/inventario, clientes, proveedores, caja, ventas, compras, reportes) implementados y probados end-to-end contra Postgres real, incluyendo una prueba de concurrencia real con 20 ventas simultáneas sobre un stock de 10 unidades (ver detalle abajo).
- **Fase 3 — Frontend React:** pendiente.

## Backend — setup local

```powershell
cd backend
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env   # y ajustar DATABASE_URL / DATABASE_URL_SYNC con tus credenciales reales de Postgres
.\venv\Scripts\python.exe -m alembic upgrade head
.\venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

- Gestor de dependencias: **pip + venv** (requirements.txt).
- ORM: SQLAlchemy 2.0 estilo `Mapped`/`mapped_column`, motor **async** (`asyncpg`) para runtime; Alembic usa una conexión **sync** (`psycopg2`) definida por separado en `DATABASE_URL_SYNC`.
- Todo el dinero, costos, precios y cantidades usa `Numeric`/`Decimal` (nunca `Float`) para evitar errores de redondeo.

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
docker run -d --name kepler_pg_tmp -e POSTGRES_USER=kepler_user -e POSTGRES_PASSWORD=kepler_password -e POSTGRES_DB=kepler_ferreteria -p 55432:5432 postgres:16-alpine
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
