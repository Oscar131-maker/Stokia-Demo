import uuid
from decimal import Decimal

from fastapi import BackgroundTasks
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.inventory import MovementType
from app.models.product import Product
from app.models.transaction import (
    CashMovementType,
    CashRegister,
    CashRegisterStatus,
    Payment,
    PaymentMethod,
    SalesDocumentType,
    Transaction,
    TransactionItem,
    TransactionStatus,
    TransactionType,
)
from app.models.user import User
from app.schemas.transaction import SaleCreate
from app.services.cash_service import add_cash_movement, require_open_register
from app.services.exceptions import BusinessRuleError, InvalidPaymentAmountError
from app.services.inventory_service import deduct_stock, increase_stock

_DOC_PREFIXES: dict[SalesDocumentType, str] = {
    SalesDocumentType.VENTA: "V",
    SalesDocumentType.PROFORMA: "P",
    SalesDocumentType.REMISION: "R",
}


async def _next_document_number(db: AsyncSession, document_type: SalesDocumentType) -> str:
    """Numeracion documental por tipo de ficha (requisito 3.6: 'control
    documental'): V-000001, P-000001, R-000001, ...

    La columna document_number tiene UNIQUE, asi que si dos cajeros generan el
    mismo numero simultaneamente, la segunda insercion falla con IntegrityError
    y el endpoint rechaza la operacion (retry manual). El volumen esperado del
    POS no justifica una secuencia dedicada por tipo de documento."""
    prefix = _DOC_PREFIXES[document_type]
    stmt = select(func.count(Transaction.id)).where(Transaction.document_type == document_type)
    count = (await db.execute(stmt)).scalar_one()
    return f"{prefix}-{count + 1:06d}"


async def create_sale(
    db: AsyncSession, current_user: User, payload: SaleCreate, background_tasks: BackgroundTasks
) -> Transaction:
    """Flujo de Ventas (POS) - Fase 2:

    1. VERIFICAR estado de caja. SI caja != Abierta, RECHAZAR operacion.
    2. EVALUAR tipo de venta:
       - Proforma: se guarda el registro, NO se altera inventario ni caja.
       - Remision o Venta: se valida existencia, se deduce inventario de la bodega
         de origen y se registra la salida en Kardex.
       - Venta (unicamente): se registra el ingreso en CashRegister permitiendo pago
         mixto (efectivo, transferencia, tarjeta).
    Todo ocurre dentro de una unica transaccion de base de datos: si cualquier paso
    falla (p.ej. InsufficientStockError), el endpoint hace rollback de todo el
    conjunto de cambios (nada de inventario/kardex/pagos queda a medias).
    """
    # Paso 1: la caja debe estar abierta para poder operar, sin importar el tipo de documento.
    register = await require_open_register(db, current_user.id)

    line_subtotals: list[Decimal] = []
    subtotal_total = Decimal("0")
    for item in payload.items:
        line_subtotal = (item.quantity * item.unit_price) - item.discount
        line_subtotals.append(line_subtotal)
        subtotal_total += line_subtotal

    total = subtotal_total - payload.discount + payload.tax

    transaction = Transaction(
        transaction_type=TransactionType.VENTA,
        document_type=payload.document_type,
        status=TransactionStatus.COMPLETADA,
        document_number=await _next_document_number(db, payload.document_type),
        customer_id=payload.customer_id,
        warehouse_id=payload.warehouse_id,
        cash_register_id=register.id if payload.document_type == SalesDocumentType.VENTA else None,
        user_id=current_user.id,
        subtotal=subtotal_total,
        discount=payload.discount,
        tax=payload.tax,
        total=total,
        notes=payload.notes,
    )
    db.add(transaction)
    await db.flush()

    is_proforma = payload.document_type == SalesDocumentType.PROFORMA

    for item, line_subtotal in zip(payload.items, line_subtotals):
        product = await db.get(Product, item.product_id)
        if product is None:
            raise BusinessRuleError(f"El producto {item.product_id} no existe")
        unit_cost = product.base_cost  # snapshot del CPP vigente al momento de la venta

        if not is_proforma:
            # Remision o Venta: SI existencia < cantidad, se lanza InsufficientStockError
            # (capturada en el endpoint) y se revierte toda la transaccion.
            await deduct_stock(
                db,
                product_id=item.product_id,
                warehouse_id=payload.warehouse_id,
                quantity=item.quantity,
                unit_cost=unit_cost,
                user_id=current_user.id,
                movement_type=MovementType.SALIDA_VENTA,
                reference_type="transaction",
                reference_id=transaction.id,
                background_tasks=background_tasks,
            )

        db.add(
            TransactionItem(
                transaction_id=transaction.id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_cost=unit_cost,
                unit_price=item.unit_price,
                discount=item.discount,
                subtotal=line_subtotal,
            )
        )

    await db.flush()

    if payload.document_type == SalesDocumentType.VENTA:
        # Pago mixto: efectivo, transferencia, tarjeta en cualquier combinacion.
        paid_total = sum((p.amount for p in payload.payments), Decimal("0"))
        if paid_total != total:
            raise InvalidPaymentAmountError(
                f"Los pagos suman {paid_total} pero el total de la venta es {total}"
            )
        for payment in payload.payments:
            db.add(
                Payment(
                    transaction_id=transaction.id,
                    method=payment.method,
                    amount=payment.amount,
                    reference=payment.reference,
                )
            )
        await db.flush()

    return transaction


async def void_sale(db: AsyncSession, current_user: User, transaction: Transaction, reason: str | None) -> None:
    """Anulacion de un documento del POS (Venta/Remision/Proforma):

    - Proforma: solo cambia el estado a ANULADA (nunca toco inventario ni caja).
    - Remision o Venta: revierte la salida de inventario re-ingresando cada item
      a la bodega de origen con kardex DEVOLUCION_CLIENTE.
    - Venta: si el turno de caja original sigue abierto, registra un egreso de
      caja por los pagos en EFECTIVO (los cobros por transferencia/tarjeta no
      afectan el efectivo fisico). Si la caja ya cerro, el documento se anula
      igual pero sin tocar caja (la diferencia quedo asentada en el arqueo).
    """
    if transaction.status == TransactionStatus.ANULADA:
        raise BusinessRuleError("El documento ya esta anulado")
    if transaction.transaction_type != TransactionType.VENTA:
        raise BusinessRuleError("Solo se pueden anular documentos de venta")

    if transaction.document_type in (SalesDocumentType.VENTA, SalesDocumentType.REMISION):
        for item in transaction.items:
            await increase_stock(
                db,
                product_id=item.product_id,
                warehouse_id=transaction.warehouse_id,
                quantity=item.quantity,
                unit_cost=item.unit_cost,
                user_id=current_user.id,
                movement_type=MovementType.DEVOLUCION_CLIENTE,
                reference_type="anulacion",
                reference_id=transaction.id,
                notes=f"Anulacion {transaction.document_number or transaction.id}",
            )

    if transaction.document_type == SalesDocumentType.VENTA and transaction.cash_register_id is not None:
        register = await db.get(CashRegister, transaction.cash_register_id)
        if register is not None and register.status == CashRegisterStatus.ABIERTA:
            cash_paid = sum(
                (p.amount for p in transaction.payments if p.method == PaymentMethod.EFECTIVO),
                Decimal("0"),
            )
            if cash_paid > 0:
                await add_cash_movement(
                    db,
                    register,
                    current_user.id,
                    CashMovementType.EGRESO,
                    cash_paid,
                    f"Anulacion de venta {transaction.document_number or transaction.id}",
                )

    transaction.status = TransactionStatus.ANULADA
    if reason:
        transaction.notes = f"{transaction.notes + ' | ' if transaction.notes else ''}ANULADA: {reason}"
    await db.flush()
