import uuid
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_db, require_roles
from app.models.actors import Customer
from app.models.inventory import Inventory, Kardex, MovementType, Warehouse
from app.models.product import CustomerSpecialPrice, PriceHistory, Product, ProductPrice
from app.models.user import RoleName, User
from app.schemas.inventory import KardexEntryRead, ProductInventoryRead
from app.schemas.product import (
    CustomerSpecialPriceCreate,
    CustomerSpecialPriceRead,
    PriceHistoryRead,
    ProductCreate,
    ProductPriceCreate,
    ProductPriceRead,
    ProductPriceUpdate,
    ProductRead,
    ProductUpdate,
)
from app.services.audit_service import log_action

router = APIRouter(prefix="/products", tags=["products"])

_CAN_MANAGE_CATALOG = (RoleName.ADMINISTRADOR, RoleName.GERENCIA, RoleName.COMPRAS)


async def _get_product_or_404(db: AsyncSession, product_id: uuid.UUID) -> Product:
    product = await db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Producto no encontrado")
    return product


@router.get("", response_model=list[ProductRead])
async def list_products(
    q: str | None = None,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE_CATALOG, RoleName.CAJERO, RoleName.BODEGA)),
) -> list[Product]:
    """Busqueda rapida por codigo o nombre (requisito 3.6: 'Busqueda rapida de
    productos y facturacion inmediata')."""
    stmt = select(Product).where(Product.active.is_(True))
    if q:
        like = f"%{q}%"
        stmt = stmt.where((Product.code.ilike(like)) | (Product.name.ilike(like)))
    result = await db.execute(stmt.order_by(Product.name))
    return list(result.scalars().all())


@router.post("", response_model=ProductRead, status_code=status.HTTP_201_CREATED)
async def create_product(
    payload: ProductCreate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE_CATALOG)),
) -> Product:
    existing = await db.execute(select(Product).where(Product.code == payload.code))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="El codigo de producto ya existe")

    product = Product(**payload.model_dump())
    db.add(product)
    await db.flush()
    await log_action(db, user_id=_current_user.id, action="crear", entity="product", entity_id=product.id, detail=product.name)
    await db.commit()
    await db.refresh(product)
    return product


@router.get("/{product_id}", response_model=ProductRead)
async def get_product(
    product_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE_CATALOG, RoleName.CAJERO, RoleName.BODEGA)),
) -> Product:
    return await _get_product_or_404(db, product_id)


@router.patch("/{product_id}", response_model=ProductRead)
async def update_product(
    product_id: uuid.UUID,
    payload: ProductUpdate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE_CATALOG)),
) -> Product:
    product = await _get_product_or_404(db, product_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(product, field, value)
    await log_action(db, user_id=_current_user.id, action="actualizar", entity="product", entity_id=product.id, detail=product.name)
    await db.commit()
    await db.refresh(product)
    return product


@router.get("/{product_id}/inventory", response_model=list[ProductInventoryRead])
async def get_product_inventory(
    product_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE_CATALOG, RoleName.BODEGA, RoleName.CAJERO)),
) -> list[dict]:
    await _get_product_or_404(db, product_id)
    stmt = (
        select(Inventory.warehouse_id, Warehouse.name, Inventory.quantity)
        .join(Warehouse, Warehouse.id == Inventory.warehouse_id)
        .where(Inventory.product_id == product_id)
    )
    result = await db.execute(stmt.order_by(Warehouse.name))
    return [
        {
            "warehouse_id": warehouse_id,
            "warehouse_name": name,
            "quantity": quantity,
        }
        for warehouse_id, name, quantity in result.all()
    ]


@router.post("/prices", response_model=ProductPriceRead, status_code=status.HTTP_201_CREATED)
async def assign_price_list(
    payload: ProductPriceCreate,
    db: AsyncSession = Depends(get_db),
    _current_user: User = Depends(require_roles(*_CAN_MANAGE_CATALOG)),
) -> ProductPrice:
    """Asocia un producto a una lista de precios con un porcentaje de utilidad.
    El precio final se calcula dinamicamente (ver ProductPrice.final_price)."""
    product = await _get_product_or_404(db, payload.product_id)

    existing = await db.execute(
        select(ProductPrice).where(
            ProductPrice.product_id == payload.product_id, ProductPrice.price_list_id == payload.price_list_id
        )
    )
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="El producto ya esta en esa lista de precios")

    product_price = ProductPrice(
        product_id=payload.product_id,
        price_list_id=payload.price_list_id,
        profit_margin_percent=payload.profit_margin_percent,
        fixed_price=payload.fixed_price,
    )
    product_price.product = product
    db.add(product_price)
    await db.flush()
    await log_action(
        db, user_id=_current_user.id, action="crear", entity="product_price",
        entity_id=product_price.id, detail=f"{product.code} en lista {payload.price_list_id}",
    )
    await db.commit()
    await db.refresh(product_price, attribute_names=["product", "price_list"])
    return product_price


@router.patch("/prices/{product_price_id}", response_model=ProductPriceRead)
async def update_price(
    product_price_id: uuid.UUID,
    payload: ProductPriceUpdate,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_roles(*_CAN_MANAGE_CATALOG)),
) -> ProductPrice:
    """Actualiza margen/precio fijo. Registra un PriceHistory para trazabilidad
    (requisito 3.2: 'Historial de modificaciones')."""
    from app.models.product import PriceHistory  # import local para evitar ciclo

    product_price = await db.get(ProductPrice, product_price_id)
    if product_price is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Precio de producto no encontrado")

    if payload.profit_margin_percent is not None and payload.profit_margin_percent != product_price.profit_margin_percent:
        db.add(
            PriceHistory(
                product_id=product_price.product_id,
                price_list_id=product_price.price_list_id,
                changed_by_id=current_user.id,
                field_changed="profit_margin_percent",
                previous_value=product_price.profit_margin_percent,
                new_value=payload.profit_margin_percent,
                reason=payload.reason,
            )
        )
        product_price.profit_margin_percent = payload.profit_margin_percent

    if payload.fixed_price is not None and payload.fixed_price != product_price.fixed_price:
        db.add(
            PriceHistory(
                product_id=product_price.product_id,
                price_list_id=product_price.price_list_id,
                changed_by_id=current_user.id,
                field_changed="fixed_price",
                previous_value=product_price.fixed_price,
                new_value=payload.fixed_price,
                reason=payload.reason,
            )
        )
        product_price.fixed_price = payload.fixed_price

    await log_action(
        db, user_id=current_user.id, action="actualizar", entity="product_price",
        entity_id=product_price.id, detail=f"producto {product_price.product_id}",
    )
    await db.commit()
    await db.refresh(product_price, attribute_names=["product", "price_list"])
    return product_price


@router.get("/{product_id}/prices", response_model=list[ProductPriceRead])
async def get_product_prices(
    product_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE_CATALOG, RoleName.CAJERO)),
) -> list[ProductPrice]:
    """Precios del producto en cada lista (con el precio final calculado)."""
    await _get_product_or_404(db, product_id)
    stmt = (
        select(ProductPrice)
        .options(selectinload(ProductPrice.price_list), selectinload(ProductPrice.product))
        .where(ProductPrice.product_id == product_id)
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.get("/{product_id}/kardex", response_model=list[KardexEntryRead])
async def get_product_kardex(
    product_id: uuid.UUID,
    warehouse_id: uuid.UUID | None = None,
    movement_type: MovementType | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE_CATALOG, RoleName.BODEGA, RoleName.CAJERO)),
) -> list[Kardex]:
    """Kardex consultable (requisito 3.1): libro contable de movimientos del
    producto, filtrable por bodega, tipo de movimiento y rango de fechas.
    Devuelve cada fila con producto, bodega y usuario resueltos."""
    await _get_product_or_404(db, product_id)
    stmt = (
        select(Kardex)
        .options(
            selectinload(Kardex.product),
            selectinload(Kardex.warehouse),
            selectinload(Kardex.user),
        )
        .where(Kardex.product_id == product_id)
    )
    if warehouse_id is not None:
        stmt = stmt.where(Kardex.warehouse_id == warehouse_id)
    if movement_type is not None:
        stmt = stmt.where(Kardex.movement_type == movement_type)
    if date_from is not None:
        stmt = stmt.where(Kardex.created_at >= datetime.combine(date_from, time.min))
    if date_to is not None:
        stmt = stmt.where(Kardex.created_at < datetime.combine(date_to + timedelta(days=1), time.min))
    stmt = stmt.order_by(Kardex.created_at.desc()).offset(offset).limit(limit)
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.get("/{product_id}/price-history", response_model=list[PriceHistoryRead])
async def get_product_price_history(
    product_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE_CATALOG)),
) -> list[PriceHistory]:
    """Historial de modificaciones de costo/margen/precio (requisito 3.2:
    trazabilidad de cambios de precio)."""
    await _get_product_or_404(db, product_id)
    stmt = (
        select(PriceHistory)
        .options(selectinload(PriceHistory.changed_by))
        .where(PriceHistory.product_id == product_id)
        .order_by(PriceHistory.created_at.desc())
        .limit(500)
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.get("/{product_id}/special-prices", response_model=list[CustomerSpecialPriceRead])
async def get_product_special_prices(
    product_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _current_user=Depends(require_roles(*_CAN_MANAGE_CATALOG, RoleName.CAJERO)),
) -> list[CustomerSpecialPrice]:
    """Precios especiales negociados por cliente para este producto."""
    await _get_product_or_404(db, product_id)
    stmt = (
        select(CustomerSpecialPrice)
        .options(selectinload(CustomerSpecialPrice.customer), selectinload(CustomerSpecialPrice.product))
        .where(CustomerSpecialPrice.product_id == product_id)
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


@router.post("/special-prices", response_model=CustomerSpecialPriceRead, status_code=status.HTTP_201_CREATED)
async def upsert_special_price(
    payload: CustomerSpecialPriceCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles(*_CAN_MANAGE_CATALOG)),
) -> CustomerSpecialPrice:
    """Crea o actualiza el precio especial de un producto para un cliente
    (requisito 3.2: 'Precio especial por cliente'). valid_until permite
    promociones/descuentos temporales."""
    await _get_product_or_404(db, payload.product_id)
    customer = await db.get(Customer, payload.customer_id)
    if customer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cliente no encontrado")

    stmt = select(CustomerSpecialPrice).where(
        CustomerSpecialPrice.product_id == payload.product_id,
        CustomerSpecialPrice.customer_id == payload.customer_id,
    )
    result = await db.execute(stmt)
    special = result.scalar_one_or_none()
    if special is None:
        special = CustomerSpecialPrice(
            product_id=payload.product_id,
            customer_id=payload.customer_id,
            fixed_price=payload.fixed_price,
            valid_until=payload.valid_until,
        )
        db.add(special)
    else:
        special.fixed_price = payload.fixed_price
        special.valid_until = payload.valid_until
    await db.flush()
    await log_action(
        db, user_id=current_user.id, action="actualizar", entity="customer_special_price",
        entity_id=special.id, detail=f"precio {payload.fixed_price} para cliente {customer.business_name}",
    )
    await db.commit()

    result = await db.execute(
        select(CustomerSpecialPrice)
        .options(selectinload(CustomerSpecialPrice.customer), selectinload(CustomerSpecialPrice.product))
        .where(CustomerSpecialPrice.id == special.id)
    )
    return result.scalar_one()


@router.delete("/special-prices/{special_price_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_special_price(
    special_price_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_roles(*_CAN_MANAGE_CATALOG)),
) -> None:
    special = await db.get(CustomerSpecialPrice, special_price_id)
    if special is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Precio especial no encontrado")
    await db.delete(special)
    await log_action(db, user_id=current_user.id, action="eliminar", entity="customer_special_price", entity_id=special_price_id)
    await db.commit()
