import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, require_roles
from app.models.inventory import Inventory, Warehouse
from app.models.product import Product, ProductPrice
from app.models.user import RoleName
from app.schemas.inventory import ProductInventoryRead
from app.schemas.product import (
    ProductCreate,
    ProductPriceCreate,
    ProductPriceRead,
    ProductPriceUpdate,
    ProductRead,
    ProductUpdate,
)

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
    _current_user=Depends(require_roles(*_CAN_MANAGE_CATALOG)),
) -> Product:
    existing = await db.execute(select(Product).where(Product.code == payload.code))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="El codigo de producto ya existe")

    product = Product(**payload.model_dump())
    db.add(product)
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
    _current_user=Depends(require_roles(*_CAN_MANAGE_CATALOG)),
) -> Product:
    product = await _get_product_or_404(db, product_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(product, field, value)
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
    _current_user=Depends(require_roles(*_CAN_MANAGE_CATALOG)),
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
    await db.commit()
    await db.refresh(product_price, attribute_names=["product"])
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

    await db.commit()
    await db.refresh(product_price, attribute_names=["product"])
    return product_price
