"""Datos de demostracion (opcional): crea una bodega, un catalogo de productos de
ferreteria, precios, un proveedor, un cliente, una caja abierta y una venta de
ejemplo. Util para revisar visualmente el dashboard/POS con datos reales sin
capturarlos a mano. Requiere haber corrido antes `python -m app.seed`.

    .\\venv\\Scripts\\python.exe -m app.seed_demo
"""
import asyncio
from decimal import Decimal

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.models.actors import Customer, CustomerType, Supplier
from app.models.inventory import Inventory, Kardex, MovementType, Warehouse
from app.models.product import PriceList, Product, ProductPrice
from app.models.transaction import (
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

PRODUCTS = [
    ("MART-16OZ", "Martillo de una carpintero 16oz", "Herramientas manuales", "Stanley", "UND", "8.50", 40, 5),
    ("TALA-750W", "Taladro percutor 750W", "Herramientas electricas", "Bosch", "UND", "62.00", 12, 3),
    ("CEM-50KG", "Cemento Portland tipo GU 50kg", "Materiales de construccion", "Holcim", "SACO", "7.20", 4, 20),
    ("TORN-3-4", "Tornillo drywall 3/4 pulg (caja x500)", "Fijaciones", "Generico", "CAJA", "4.10", 60, 10),
    ("PINT-GAL-BL", "Pintura latex blanca galon", "Pinturas", "Condor", "GAL", "14.30", 18, 6),
    ("CABLE-12", "Cable electrico THHN #12 (rollo 100m)", "Electricidad", "Electrocables", "ROLLO", "48.00", 6, 2),
    ("LLAVE-AJ-10", "Llave ajustable 10 pulg", "Herramientas manuales", "Truper", "UND", "6.75", 25, 5),
    ("TUBO-PVC-2", "Tubo PVC 2 pulg x 3m", "Plomeria", "Plastigama", "UND", "5.40", 2, 15),
]


async def main() -> None:
    async with AsyncSessionLocal() as db:
        admin = (await db.execute(select(User).where(User.username == "admin"))).scalar_one_or_none()
        if admin is None:
            print("No existe el usuario 'admin'. Corre primero: python -m app.seed")
            return

        warehouse = (await db.execute(select(Warehouse).where(Warehouse.code == "BOD-01"))).scalar_one_or_none()
        if warehouse is None:
            warehouse = Warehouse(code="BOD-01", name="Bodega Principal", address="Av. Industrial 123")
            db.add(warehouse)
            await db.flush()

        price_list = (await db.execute(select(PriceList).where(PriceList.name == "Publico general"))).scalar_one_or_none()
        if price_list is None:
            price_list = PriceList(name="Publico general", description="Lista de precios estandar de mostrador")
            db.add(price_list)
            await db.flush()

        supplier = (await db.execute(select(Supplier).where(Supplier.tax_id == "1790000000001"))).scalar_one_or_none()
        if supplier is None:
            supplier = Supplier(business_name="Distribuidora Ferretera del Norte", tax_id="1790000000001", phone="0999111222")
            db.add(supplier)
            await db.flush()

        customer = (await db.execute(select(Customer).where(Customer.tax_id == "0999999999"))).scalar_one_or_none()
        if customer is None:
            customer = Customer(business_name="Consumidor Final", tax_id="0999999999", customer_type=CustomerType.GENERAL)
            db.add(customer)
            await db.flush()

        created_products = []
        for code, name, category, brand, unit, cost, qty, min_stock in PRODUCTS:
            product = (await db.execute(select(Product).where(Product.code == code))).scalar_one_or_none()
            if product is None:
                product = Product(code=code, name=name, category=category, brand=brand, unit_of_measure=unit, base_cost=Decimal(cost))
                db.add(product)
                await db.flush()
                db.add(ProductPrice(product_id=product.id, price_list_id=price_list.id, profit_margin_percent=Decimal("35")))

                inventory = Inventory(product_id=product.id, warehouse_id=warehouse.id, quantity=Decimal(qty), min_stock=Decimal(min_stock))
                db.add(inventory)
                await db.flush()
                db.add(Kardex(
                    inventory_id=inventory.id, product_id=product.id, warehouse_id=warehouse.id,
                    movement_type=MovementType.ENTRADA_COMPRA, quantity=Decimal(qty), unit_cost=Decimal(cost),
                    balance_after=Decimal(qty), user_id=admin.id, reference_type="ajuste_manual", notes="Carga inicial demo",
                ))
            created_products.append(product)
        await db.flush()

        # Una caja abierta y una venta de ejemplo para poblar el dashboard.
        register = (await db.execute(
            select(CashRegister).where(CashRegister.opened_by_id == admin.id, CashRegister.status == CashRegisterStatus.ABIERTA)
        )).scalar_one_or_none()
        if register is None:
            register = CashRegister(opened_by_id=admin.id, status=CashRegisterStatus.ABIERTA, opening_amount=Decimal("50.00"))
            db.add(register)
            await db.flush()

        martillo = created_products[0]
        taladro = created_products[1]

        existing_sale = (await db.execute(select(Transaction).where(Transaction.notes == "Venta demo Fase 3"))).scalar_one_or_none()
        if existing_sale is None:
            sale = Transaction(
                transaction_type=TransactionType.VENTA, document_type=SalesDocumentType.VENTA, status=TransactionStatus.COMPLETADA,
                customer_id=customer.id, warehouse_id=warehouse.id, cash_register_id=register.id, user_id=admin.id,
                subtotal=Decimal("93.50"), discount=Decimal("0"), tax=Decimal("0"), total=Decimal("93.50"), notes="Venta demo Fase 3",
            )
            db.add(sale)
            await db.flush()
            db.add(TransactionItem(transaction_id=sale.id, product_id=martillo.id, quantity=Decimal("3"), unit_cost=martillo.base_cost, unit_price=Decimal("11.50"), discount=Decimal("0"), subtotal=Decimal("34.50")))
            db.add(TransactionItem(transaction_id=sale.id, product_id=taladro.id, quantity=Decimal("1"), unit_cost=taladro.base_cost, unit_price=Decimal("59.00"), discount=Decimal("0"), subtotal=Decimal("59.00")))
            db.add(Payment(transaction_id=sale.id, method=PaymentMethod.EFECTIVO, amount=Decimal("93.50")))

            # Reflejar la deduccion de inventario correspondiente a esta venta demo.
            for product, qty in [(martillo, Decimal("3")), (taladro, Decimal("1"))]:
                inv = (await db.execute(select(Inventory).where(Inventory.product_id == product.id, Inventory.warehouse_id == warehouse.id))).scalar_one()
                inv.quantity -= qty
                db.add(Kardex(
                    inventory_id=inv.id, product_id=product.id, warehouse_id=warehouse.id,
                    movement_type=MovementType.SALIDA_VENTA, quantity=qty, unit_cost=product.base_cost,
                    balance_after=inv.quantity, user_id=admin.id, reference_type="transaction", reference_id=sale.id,
                ))

        await db.commit()
        print("Datos de demostracion listos: bodega, productos, precios, proveedor, cliente, caja abierta y una venta.")


if __name__ == "__main__":
    asyncio.run(main())
