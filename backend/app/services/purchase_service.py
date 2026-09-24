import uuid
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.inventory import Inventory, MovementType
from app.models.product import PriceHistory, Product
from app.models.transaction import Transaction, TransactionItem, TransactionStatus, TransactionType
from app.models.user import User
from app.schemas.transaction import PurchaseCreate
from app.services.exceptions import BusinessRuleError
from app.services.inventory_service import increase_stock

_COST_QUANTIZE = Decimal("0.0001")


async def _get_locked_product(db: AsyncSession, product_id: uuid.UUID) -> Product:
    """Bloquea la fila del producto para serializar el recalculo de su Costo
    Promedio Ponderado ante compras concurrentes del mismo producto."""
    stmt = select(Product).where(Product.id == product_id).with_for_update()
    result = await db.execute(stmt)
    product = result.scalar_one_or_none()
    if product is None:
        raise BusinessRuleError(f"El producto {product_id} no existe")
    return product


async def _total_quantity_across_warehouses(db: AsyncSession, product_id: uuid.UUID) -> Decimal:
    stmt = select(Inventory).where(Inventory.product_id == product_id)
    result = await db.execute(stmt)
    return sum((row.quantity for row in result.scalars().all()), Decimal("0"))


async def _update_weighted_average_cost(
    db: AsyncSession, product: Product, received_qty: Decimal, purchase_unit_cost: Decimal, user_id: uuid.UUID
) -> Decimal:
    """Recalcula el costo del producto usando Costo Promedio Ponderado (CPP):

        nuevo_costo = (existencia_total_actual * costo_actual + cantidad_recibida * costo_compra)
                      / (existencia_total_actual + cantidad_recibida)

    NUNCA se sobreescribe base_cost ciegamente con el ultimo precio de compra
    (eso distorsionaria el margen historico, ver advertencia del brief). Se
    registra el cambio en PriceHistory para trazabilidad."""
    previous_cost = product.base_cost
    total_qty_before = await _total_quantity_across_warehouses(db, product.id)

    if total_qty_before <= 0:
        new_cost = purchase_unit_cost
    else:
        new_cost = (
            (total_qty_before * previous_cost) + (received_qty * purchase_unit_cost)
        ) / (total_qty_before + received_qty)
        new_cost = new_cost.quantize(_COST_QUANTIZE)

    if new_cost != previous_cost:
        product.base_cost = new_cost
        db.add(
            PriceHistory(
                product_id=product.id,
                changed_by_id=user_id,
                field_changed="base_cost",
                previous_value=previous_cost,
                new_value=new_cost,
                reason="Recepcion de compra (recalculo de Costo Promedio Ponderado)",
            )
        )
        await db.flush()

    return new_cost


async def receive_purchase(db: AsyncSession, current_user: User, payload: PurchaseCreate) -> Transaction:
    """Flujo de Abastecimiento (Compras) - Fase 2:

    Al recibir mercaderia:
    1. Actualizar el costo de adquisicion del producto (Costo Promedio Ponderado).
    2. Incrementar existencias en la bodega de destino.
    3. Registrar ingreso en el Kardex.
    """
    transaction = Transaction(
        transaction_type=TransactionType.COMPRA,
        document_type=None,
        status=TransactionStatus.COMPLETADA,
        supplier_id=payload.supplier_id,
        warehouse_id=payload.warehouse_id,
        user_id=current_user.id,
        subtotal=Decimal("0"),
        discount=Decimal("0"),
        tax=Decimal("0"),
        total=Decimal("0"),
        notes=payload.notes,
    )
    db.add(transaction)
    await db.flush()

    subtotal_total = Decimal("0")

    for item in payload.items:
        product = await _get_locked_product(db, item.product_id)
        await _update_weighted_average_cost(db, product, item.quantity, item.unit_cost, current_user.id)

        await increase_stock(
            db,
            product_id=item.product_id,
            warehouse_id=payload.warehouse_id,
            quantity=item.quantity,
            unit_cost=item.unit_cost,
            user_id=current_user.id,
            movement_type=MovementType.ENTRADA_COMPRA,
            reference_type="transaction",
            reference_id=transaction.id,
        )

        line_subtotal = item.quantity * item.unit_cost
        subtotal_total += line_subtotal
        db.add(
            TransactionItem(
                transaction_id=transaction.id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_cost=item.unit_cost,
                unit_price=item.unit_cost,
                discount=Decimal("0"),
                subtotal=line_subtotal,
            )
        )

    transaction.subtotal = subtotal_total
    transaction.total = subtotal_total
    await db.flush()

    return transaction
