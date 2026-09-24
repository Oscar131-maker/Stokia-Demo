import uuid
from decimal import Decimal

from fastapi import BackgroundTasks
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.alerts import notify_low_stock
from app.models.inventory import Inventory, Kardex, MovementType
from app.services.exceptions import InsufficientStockError


async def get_locked_inventory(db: AsyncSession, product_id: uuid.UUID, warehouse_id: uuid.UUID) -> Inventory | None:
    """Obtiene la fila de Inventory bloqueandola con SELECT ... FOR UPDATE.

    Esto es lo que evita la race condition descrita en el brief: si dos cajeros
    intentan vender el mismo producto de la misma bodega al mismo tiempo, la
    segunda transaccion queda esperando (bloqueada por Postgres a nivel de fila)
    hasta que la primera confirme o revierta, en lugar de que ambas lean el mismo
    saldo "viejo" y sobre-vendan el stock.
    """
    stmt = select(Inventory).where(
        Inventory.product_id == product_id,
        Inventory.warehouse_id == warehouse_id,
    ).with_for_update()
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def get_or_create_locked_inventory(db: AsyncSession, product_id: uuid.UUID, warehouse_id: uuid.UUID) -> Inventory:
    inventory = await get_locked_inventory(db, product_id, warehouse_id)
    if inventory is not None:
        return inventory

    inventory = Inventory(product_id=product_id, warehouse_id=warehouse_id, quantity=Decimal("0"), min_stock=Decimal("0"))
    db.add(inventory)
    await db.flush()
    return inventory


async def register_kardex(
    db: AsyncSession,
    inventory: Inventory,
    movement_type: MovementType,
    quantity: Decimal,
    unit_cost: Decimal,
    user_id: uuid.UUID,
    reference_type: str,
    reference_id: uuid.UUID | None = None,
    notes: str | None = None,
) -> Kardex:
    """Inserta un registro INMUTABLE de Kardex. Nunca se debe hacer UPDATE/DELETE
    sobre una fila existente de Kardex (ver comentario en app/models/inventory.py)."""
    kardex = Kardex(
        inventory_id=inventory.id,
        product_id=inventory.product_id,
        warehouse_id=inventory.warehouse_id,
        movement_type=movement_type,
        quantity=quantity,
        unit_cost=unit_cost,
        balance_after=inventory.quantity,
        user_id=user_id,
        reference_type=reference_type,
        reference_id=reference_id,
        notes=notes,
    )
    db.add(kardex)
    await db.flush()
    return kardex


async def deduct_stock(
    db: AsyncSession,
    *,
    product_id: uuid.UUID,
    warehouse_id: uuid.UUID,
    quantity: Decimal,
    unit_cost: Decimal,
    user_id: uuid.UUID,
    movement_type: MovementType,
    reference_type: str,
    reference_id: uuid.UUID | None,
    background_tasks: BackgroundTasks | None = None,
    notes: str | None = None,
) -> Inventory:
    """Deduce existencias de una bodega especifica, con bloqueo de fila.

    Regla de negocio (Fase 2 - Flujo de Ventas):
    1. Validar existencias en la bodega de origen seleccionada.
    2. SI existencia < cantidad solicitada, RECHAZAR (se lanza InsufficientStockError,
       el llamador debe hacer rollback de toda la transaccion).
    3. Deducir inventario de la bodega especifica.
    4. Registrar salida en el Kardex.
    Luego evalua el saldo resultante: si <= stock minimo, emite alerta asincrona.
    """
    inventory = await get_locked_inventory(db, product_id, warehouse_id)
    if inventory is None or inventory.quantity < quantity:
        available = inventory.quantity if inventory is not None else Decimal("0")
        raise InsufficientStockError(product_id, warehouse_id, available, quantity)

    inventory.quantity -= quantity
    await db.flush()

    await register_kardex(
        db, inventory, movement_type, quantity, unit_cost, user_id, reference_type, reference_id, notes
    )

    if inventory.is_low_stock and background_tasks is not None:
        background_tasks.add_task(notify_low_stock, product_id, warehouse_id, inventory.quantity, inventory.min_stock)

    return inventory


async def increase_stock(
    db: AsyncSession,
    *,
    product_id: uuid.UUID,
    warehouse_id: uuid.UUID,
    quantity: Decimal,
    unit_cost: Decimal,
    user_id: uuid.UUID,
    movement_type: MovementType,
    reference_type: str,
    reference_id: uuid.UUID | None,
    notes: str | None = None,
) -> Inventory:
    """Incrementa existencias (compras, ajustes positivos, devoluciones de cliente)."""
    inventory = await get_or_create_locked_inventory(db, product_id, warehouse_id)
    inventory.quantity += quantity
    await db.flush()

    await register_kardex(
        db, inventory, movement_type, quantity, unit_cost, user_id, reference_type, reference_id, notes
    )
    return inventory
