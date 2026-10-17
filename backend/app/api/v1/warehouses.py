import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_roles
from app.models.inventory import Inventory, Warehouse
from app.models.user import RoleName
from app.schemas.inventory import (
    InventoryRead,
    InventorySetMinStock,
    KardexRead,
    StockAdjustment,
    WarehouseCreate,
    WarehouseRead,
    WarehouseUpdate,
)
from app.models.inventory import Kardex, MovementType
from app.models.user import User
from app.services.audit_service import log_action
from app.services.exceptions import InsufficientStockError
from app.services.inventory_service import deduct_stock, increase_stock

router = APIRouter(prefix="/warehouses", tags=["warehouses"])

_CAN_MANAGE = (RoleName.ADMINISTRADOR, RoleName.GERENCIA)
_CAN_VIEW_STOCK = (RoleName.ADMINISTRADOR, RoleName.GERENCIA, RoleName.BODEGA, RoleName.CAJERO, RoleName.COMPRAS)


@router.get("", response_model=list[WarehouseRead])
async def list_warehouses(db: AsyncSession = Depends(get_db)) -> list[Warehouse]:
    result = await db.execute(select(Warehouse).where(Warehouse.active.is_(True)))
    return list(result.scalars().all())


@router.post("", response_model=WarehouseRead, status_code=status.HTTP_201_CREATED)
async def create_warehouse(
    payload: WarehouseCreate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE)),
) -> Warehouse:
    existing = await db.execute(select(Warehouse).where(Warehouse.code == payload.code))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="El codigo de bodega ya existe")

    warehouse = Warehouse(**payload.model_dump())
    db.add(warehouse)
    await db.flush()
    await log_action(db, user_id=_current_user.id, action="crear", entity="warehouse", entity_id=warehouse.id, detail=warehouse.name)
    await db.commit()
    await db.refresh(warehouse)
    return warehouse


@router.get("/{warehouse_id}", response_model=WarehouseRead)
async def get_warehouse(
    warehouse_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE)),
) -> Warehouse:
    warehouse = await db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bodega no encontrada")
    return warehouse


@router.patch("/{warehouse_id}", response_model=WarehouseRead)
async def update_warehouse(
    warehouse_id: uuid.UUID,
    payload: WarehouseUpdate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE)),
) -> Warehouse:
    warehouse = await db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bodega no encontrada")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(warehouse, field, value)
    await log_action(db, user_id=_current_user.id, action="actualizar", entity="warehouse", entity_id=warehouse.id, detail=warehouse.name)
    await db.commit()
    await db.refresh(warehouse)
    return warehouse


@router.delete("/{warehouse_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_warehouse(
    warehouse_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE)),
) -> None:
    warehouse = await db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bodega no encontrada")
    warehouse.active = False
    await log_action(db, user_id=_current_user.id, action="eliminar", entity="warehouse", entity_id=warehouse.id, detail=warehouse.name)
    await db.commit()


@router.get("/{warehouse_id}/inventory", response_model=list[InventoryRead])
async def get_warehouse_inventory(
    warehouse_id: uuid.UUID,
    low_stock_only: bool = False,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_VIEW_STOCK)),
) -> list[Inventory]:
    """Existencias por bodega y alertas de stock minimo/productos agotados
    (requisito 3.1)."""
    stmt = select(Inventory).where(Inventory.warehouse_id == warehouse_id)
    result = await db.execute(stmt)
    items = list(result.scalars().all())
    if low_stock_only:
        items = [i for i in items if i.is_low_stock]
    return items


@router.patch("/{warehouse_id}/inventory/{product_id}/min-stock", response_model=InventoryRead)
async def set_min_stock(
    warehouse_id: uuid.UUID,
    product_id: uuid.UUID,
    payload: InventorySetMinStock,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE, RoleName.BODEGA)),
) -> Inventory:
    stmt = select(Inventory).where(Inventory.product_id == product_id, Inventory.warehouse_id == warehouse_id)
    result = await db.execute(stmt)
    inventory = result.scalar_one_or_none()
    if inventory is None:
        inventory = Inventory(product_id=product_id, warehouse_id=warehouse_id, quantity=Decimal("0"), min_stock=payload.min_stock)
        db.add(inventory)
    else:
        inventory.min_stock = payload.min_stock
    await db.commit()
    await db.refresh(inventory)
    return inventory


@router.post("/inventory/adjustments", response_model=KardexRead, status_code=status.HTTP_201_CREATED)
async def adjust_stock(
    payload: StockAdjustment,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles(*_CAN_MANAGE, RoleName.BODEGA)),
) -> Kardex:
    """Ajuste manual de inventario (conciliacion de inventario fisico, mermas, etc.),
    siempre queda registrado en el Kardex (requisito 3.1: 'Kardex de movimientos,
    inventario fisico y conciliacion')."""
    try:
        if payload.positive:
            inventory = await increase_stock(
                db,
                product_id=payload.product_id,
                warehouse_id=payload.warehouse_id,
                quantity=payload.quantity,
                unit_cost=Decimal("0"),
                user_id=current_user.id,
                movement_type=MovementType.AJUSTE_POSITIVO,
                reference_type="ajuste_manual",
                reference_id=None,
                notes=payload.notes,
            )
        else:
            inventory = await deduct_stock(
                db,
                product_id=payload.product_id,
                warehouse_id=payload.warehouse_id,
                quantity=payload.quantity,
                unit_cost=Decimal("0"),
                user_id=current_user.id,
                movement_type=MovementType.AJUSTE_NEGATIVO,
                reference_type="ajuste_manual",
                reference_id=None,
                notes=payload.notes,
            )
    except InsufficientStockError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    await log_action(
        db, user_id=current_user.id, action="crear", entity="stock_adjustment",
        detail=f"{'+' if payload.positive else '-'}{payload.quantity} producto {payload.product_id} en bodega {payload.warehouse_id}",
    )
    await db.commit()

    result = await db.execute(
        select(Kardex).where(Kardex.inventory_id == inventory.id).order_by(Kardex.created_at.desc()).limit(1)
    )
    return result.scalar_one()
