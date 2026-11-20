"""Dataset completo de demostracion para el demo de Stokia.

Crea (de forma idempotente, seguro correrlo en cada arranque):
- Categorias, 2 bodegas y ~20 productos de ferreteria con marcas y unidades reales.
- 3 listas de precios (margenes distintos + una promocion con precio fijo).
- 4 clientes (por tipo) y 3 proveedores, con precios especiales negociados.
- 3 usuarios extra por rol (cajero/gerente/bodega, clave Demo1234!).
- 2 ordenes de compra retrofechadas; la segunda recalcula el CPP de 4 productos
  y deja rastro en PriceHistory.
- ~14 ventas repartidas en los ultimos 10 dias (efectivo, tarjeta, transferencia
  y pago mixto), una remision, una proforma y una venta anulada con su
  reversion de inventario en Kardex.
- Cajas cerradas por dia con arqueo (expected/counted/difference) y una caja
  ABIERTA hoy con movimientos manuales, para mostrar el POS funcionando.
- Movimientos de Kardex y entradas de bitacora (AuditLog) retrofechados.

Los `created_at` se retrofechan para que el dashboard y los reportes muestren
actividad real del mes. Requiere haber corrido antes `python -m app.seed`.

    .\\venv\\Scripts\\python.exe -m app.seed_demo
"""
import asyncio
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.core.security import hash_password
from app.models.actors import Customer, CustomerType, Supplier
from app.models.audit import AuditLog
from app.models.category import Category
from app.models.inventory import Inventory, Kardex, MovementType, Warehouse
from app.models.product import (
    CustomerSpecialPrice,
    PriceHistory,
    PriceList,
    Product,
    ProductPrice,
)
from app.models.transaction import (
    CashMovement,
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
from app.models.user import Role, RoleName, User

NOW = datetime.now(timezone.utc)

# Tasa USD -> NIO para escalar los montos del dataset a cordobas (misma que
# la migracion b7e2c3a1f901 de conversion de moneda).
RATE = Decimal("36.6243")


def nio(value: str) -> Decimal:
    """Convierte un monto del dataset (expresado en USD de referencia) a cordobas."""
    return (Decimal(value) * RATE).quantize(Decimal("0.0001"))


def days_ago(days: float, hour: int = 10) -> datetime:
    """Marca de tiempo retrofechada (hora aproximada del dia, UTC)."""
    base = NOW - timedelta(days=days)
    return base.replace(hour=hour, minute=0, second=0)


# code, nombre, categoria, marca, unidad, costo, stock_inicial(OC-00001), min_stock
PRODUCTS = [
    ("MART-16OZ", "Martillo de una carpintero 16oz", "Herramientas Manuales", "Stanley", "UND", "8.50", 60, 5),
    ("TALA-750W", "Taladro percutor 750W 13mm", "Herramientas Electricas", "Bosch", "UND", "62.00", 20, 3),
    ("AMOL-4-1/2", "Amoladora angular 4 1/2 pulg 850W", "Herramientas Electricas", "Makita", "UND", "45.50", 15, 3),
    ("CEM-50KG", "Cemento Portland tipo GU 50kg", "Materiales de Construccion", "Holcim", "SACO", "7.20", 80, 15),
    ("TORN-3-4", "Tornillo drywall 3/4 pulg (caja x500)", "Fijaciones", "Generico", "CAJA", "4.10", 70, 10),
    ("CLAV-2", "Clavo para concreto 2 pulg (kg)", "Fijaciones", "Generico", "KG", "2.30", 25, 5),
    ("CAD-3-8", "Cadena galvanizada 3/8 pulg (metro)", "Fijaciones", "Generico", "METRO", "1.90", 0, 5),
    ("PINT-GAL-BL", "Pintura latex blanca galon", "Pinturas", "Condor", "GAL", "14.30", 24, 25),
    ("BROCHA-3", "Brocha 3 pulg cerda natural", "Pinturas", "Truper", "UND", "1.85", 40, 8),
    ("CABLE-12", "Cable electrico THHN #12 (rollo 100m)", "Electricidad", "Electrocables", "ROLLO", "48.00", 10, 20),
    ("TOMA-DOB", "Tomacorriente doble empotrado", "Electricidad", "Legrand", "UND", "3.25", 30, 6),
    ("LLAVE-AJ-10", "Llave ajustable 10 pulg", "Herramientas Manuales", "Truper", "UND", "6.75", 30, 5),
    ("TUBO-PVC-2", "Tubo PVC 2 pulg x 3m", "Plomeria", "Plastigama", "UND", "5.40", 45, 12),
    ("CODO-PVC-2", "Codo PVC 90 grados 2 pulg", "Plomeria", "Plastigama", "UND", "0.85", 60, 15),
    ("SILIC-TRAN", "Silicona transparente 280ml", "Adhesivos y Selladores", "Sika", "UND", "3.90", 35, 8),
    ("DISCO-CORT", "Disco de corte metal 4 1/2 pulg (x10)", "Herramientas Electricas", "Norton", "JUEGO", "6.20", 22, 6),
    ("GUANTE-CU", "Guantes de cuero reforzado", "Seguridad", "Generico", "PAR", "2.80", 50, 10),
    ("CASCO-SEG", "Casco de seguridad amarillo", "Seguridad", "SteelPro", "UND", "7.60", 18, 5),
    ("ESC-6P", "Escalera de aluminio 6 pasos", "Herramientas Manuales", "Cuprum", "UND", "38.50", 8, 10),
    ("WINCH-5M", "Flexometro 5m cinta metrica", "Herramientas Manuales", "Stanley", "UND", "3.40", 35, 8),
    ("TUERCA-1/4", "Tuerca hexagonal 1/4 pulg (bolsa x100)", "Fijaciones", "Generico", "BOLSA", "1.50", 45, 10),
]

CATEGORIES = sorted({p[2] for p in PRODUCTS})

# (code, qty, costo) — segunda orden de compra que recalcula el CPP.
RESTOCK = [
    ("CEM-50KG", 60, "7.85"),
    ("TORN-3-4", 40, "4.35"),
    ("CABLE-12", 8, "52.00"),
    ("TALA-750W", 8, "65.00"),
]

# doc, dia, cliente, items[(code, qty, precio)], pagos[(metodo, monto)], estado
# (los precios coinciden con listas/precios especiales sembrados abajo)
SALES = [
    ("V-00001", 10, "final", [("MART-16OZ", 2, "11.50"), ("BROCHA-3", 3, "2.50")], [("efectivo", "30.50")], "completada"),
    ("V-00002", 10, "final", [("TORN-3-4", 2, "5.50"), ("TUERCA-1/4", 3, "2.00")], [("tarjeta", "17.00")], "completada"),
    ("V-00003", 8, "andina", [("CEM-50KG", 10, "8.90"), ("ESC-6P", 1, "48.00")], [("transferencia", "137.00")], "completada"),
    ("V-00004", 8, "final", [("GUANTE-CU", 5, "3.80"), ("LLAVE-AJ-10", 2, "9.10")], [("efectivo", "37.20")], "completada"),
    ("V-00005", 6, "final", [("PINT-GAL-BL", 3, "19.30"), ("BROCHA-3", 4, "2.50"), ("CODO-PVC-2", 5, "1.15")],
     [("efectivo", "40.00"), ("tarjeta", "33.65")], "completada"),
    ("V-00006", 6, "tornillo", [("TUBO-PVC-2", 8, "6.40"), ("CODO-PVC-2", 10, "1.00")], [("transferencia", "61.20")], "completada"),
    ("V-00007", 3, "final", [("WINCH-5M", 4, "4.60"), ("SILIC-TRAN", 3, "5.25")], [("efectivo", "34.15")], "completada"),
    ("V-00008", 3, "juan", [("AMOL-4-1/2", 1, "61.40"), ("DISCO-CORT", 2, "8.40")], [("efectivo", "78.20")], "completada"),
    ("V-00009", 2, "final", [("CABLE-12", 2, "64.80")], [("tarjeta", "129.60")], "completada"),
    ("V-00010", 2, "final", [("CASCO-SEG", 3, "10.25"), ("GUANTE-CU", 4, "3.80")], [("efectivo", "45.95")], "anulada"),
    ("V-00011", 1, "andina", [("CEM-50KG", 12, "8.90")], [("transferencia", "106.80")], "completada"),
    ("V-00012", 1, "final", [("TOMA-DOB", 6, "4.40"), ("LLAVE-AJ-10", 1, "9.10")], [("efectivo", "35.50")], "completada"),
    ("V-00013", 0, "final", [("MART-16OZ", 1, "11.50"), ("TUERCA-1/4", 2, "2.00")], [("efectivo", "15.50")], "completada"),
    ("V-00014", 0, "tornillo", [("TUBO-PVC-2", 5, "6.40"), ("CODO-PVC-2", 5, "1.00")], [("efectivo", "37.00")], "completada"),
]

REMISSIONS = [
    ("R-00001", 0, "andina", [("CEM-50KG", 20, "8.90")]),
    ("R-00002", 4, "tornillo", [("TUBO-PVC-2", 10, "6.40")]),
]

PROFORMAS = [
    ("P-00001", 1, "juan", [("TALA-750W", 2, "83.70"), ("DISCO-CORT", 3, "8.40")]),
]

# Movimientos manuales por dia de caja: (dia, tipo, monto, concepto)
CASH_MOVEMENTS = [
    (6, CashMovementType.EGRESO, "10.00", "Retiro para mensajeria"),
    (0, CashMovementType.INGRESO, "20.00", "Reposicion de cambio chico"),
    (0, CashMovementType.EGRESO, "15.00", "Compra de utiles de limpieza"),
]

PAY_METHOD = {
    "efectivo": PaymentMethod.EFECTIVO,
    "tarjeta": PaymentMethod.TARJETA,
    "transferencia": PaymentMethod.TRANSFERENCIA,
}


async def get_or_create(db, model, key_field, key_value, **defaults):
    entity = (await db.execute(select(model).where(key_field == key_value))).scalar_one_or_none()
    if entity is None:
        entity = model(**{key_field.key: key_value, **defaults})
        db.add(entity)
        await db.flush()
    return entity


async def main() -> None:
    async with AsyncSessionLocal() as db:
        admin = (await db.execute(select(User).where(User.username == "admin"))).scalar_one_or_none()
        if admin is None:
            print("No existe el usuario 'admin'. Corre primero: python -m app.seed")
            return

        # --- Usuarios demo por rol (clave de demo, cambiar en produccion real) ---
        demo_users = {"admin": admin}
        for username, full_name, role_name in [
            ("cajero1", "Maria Cajas", RoleName.CAJERO),
            ("gerente1", "Carlos Gerente", RoleName.GERENCIA),
            ("bodega1", "Luis Bodega", RoleName.BODEGA),
        ]:
            user = (await db.execute(select(User).where(User.username == username))).scalar_one_or_none()
            if user is None:
                role = (await db.execute(select(Role).where(Role.name == role_name))).scalar_one()
                user = User(username=username, full_name=full_name, hashed_password=hash_password("Demo1234!"), role_id=role.id)
                db.add(user)
                await db.flush()
            demo_users[username] = user

        # --- Catalogo base ---
        for name in CATEGORIES:
            await get_or_create(db, Category, Category.name, name)

        wh = await get_or_create(db, Warehouse, Warehouse.code, "BOD-01", name="Bodega Principal", address="Av. Industrial 123")
        await get_or_create(db, Warehouse, Warehouse.code, "BOD-02", name="Sucursal Norte", address="Calle 10 y Av. Central")

        list_general = await get_or_create(db, PriceList, PriceList.name, "Publico general", description="Precios de mostrador")
        list_mayor = await get_or_create(db, PriceList, PriceList.name, "Mayorista", description="Clientes mayoristas y obra")
        list_dist = await get_or_create(db, PriceList, PriceList.name, "Distribuidor", description="Reventa a otras ferreterias")

        prov1 = await get_or_create(db, Supplier, Supplier.tax_id, "1790000000001",
                                    business_name="Distribuidora Ferretera del Norte", phone="0999111222",
                                    contact_name="Sandra Vera", email="ventas@ferrenorte.ec")
        prov2 = await get_or_create(db, Supplier, Supplier.tax_id, "1792222333001",
                                    business_name="Tornillos y Fijaciones S.A.", phone="022555444",
                                    contact_name="Pablo Ruiz")
        prov3 = await get_or_create(db, Supplier, Supplier.tax_id, "0991112223001",
                                    business_name="Pinturas Condor - Planta Guayaquil", phone="042888999")

        cust_final = await get_or_create(db, Customer, Customer.tax_id, "0999999999",
                                         business_name="Consumidor Final", customer_type=CustomerType.GENERAL)
        cust_andina = await get_or_create(db, Customer, Customer.tax_id, "1791234567001",
                                          business_name="Construcciones Andina Cia. Ltda.", customer_type=CustomerType.MAYORISTA,
                                          contact_name="Ing. Raul Mora", phone="0987654321", credit_terms_days=30,
                                          email="compras@consandina.ec", address="Av. de la Prensa Km 4")
        cust_tornillo = await get_or_create(db, Customer, Customer.tax_id, "1709876543001",
                                            business_name="Ferreteria El Tornillo", customer_type=CustomerType.DISTRIBUIDOR,
                                            contact_name="Luz Paredes", phone="0991122334", credit_terms_days=15)
        cust_juan = await get_or_create(db, Customer, Customer.tax_id, "1712345678",
                                        business_name="Juan Perez - Constructor independiente", customer_type=CustomerType.CREDITO,
                                        phone="0961234567", credit_terms_days=15)
        customers = {"final": cust_final, "andina": cust_andina, "tornillo": cust_tornillo, "juan": cust_juan}

        # --- Productos + precios por lista + inventario (get-or-create por codigo) ---
        margins = {list_general.id: Decimal("35"), list_mayor.id: Decimal("24"), list_dist.id: Decimal("16")}
        products: dict[str, Product] = {}
        inventories: dict[str, Inventory] = {}
        balances: dict[str, Decimal] = {}

        for code, name, category, brand, unit, cost, initial_qty, min_stock in PRODUCTS:
            product = (await db.execute(select(Product).where(Product.code == code))).scalar_one_or_none()
            if product is None:
                product = Product(code=code, name=name, category=category, brand=brand,
                                  unit_of_measure=unit, base_cost=nio(cost))
                db.add(product)
                await db.flush()
            products[code] = product
            balances[code] = Decimal(0)

            for list_id, margin in margins.items():
                existing_price = (await db.execute(
                    select(ProductPrice).where(
                        ProductPrice.product_id == product.id, ProductPrice.price_list_id == list_id
                    )
                )).scalar_one_or_none()
                if existing_price is None:
                    db.add(ProductPrice(product_id=product.id, price_list_id=list_id, profit_margin_percent=margin))

            inventory = (await db.execute(
                select(Inventory).where(Inventory.product_id == product.id, Inventory.warehouse_id == wh.id)
            )).scalar_one_or_none()
            if inventory is None:
                inventory = Inventory(product_id=product.id, warehouse_id=wh.id, quantity=Decimal(0), min_stock=Decimal(min_stock))
                db.add(inventory)
                await db.flush()
            inventories[code] = inventory
        await db.flush()

        # Promocion puntual: precio fijo en lista general para la pintura.
        promo = (await db.execute(
            select(ProductPrice).where(
                ProductPrice.product_id == products["PINT-GAL-BL"].id,
                ProductPrice.price_list_id == list_general.id,
            )
        )).scalar_one_or_none()
        if promo is not None and promo.fixed_price is None:
            promo.fixed_price = nio("19.30")

        # Precios especiales negociados por cliente (los mismos usados en las ventas demo).
        for code, cust, price in [
            ("CEM-50KG", cust_andina, "8.90"), ("ESC-6P", cust_andina, "48.00"),
            ("TUBO-PVC-2", cust_tornillo, "6.40"), ("CODO-PVC-2", cust_tornillo, "1.00"),
        ]:
            existing_sp = (await db.execute(
                select(CustomerSpecialPrice).where(
                    CustomerSpecialPrice.product_id == products[code].id,
                    CustomerSpecialPrice.customer_id == cust.id,
                )
            )).scalar_one_or_none()
            if existing_sp is None:
                db.add(CustomerSpecialPrice(product_id=products[code].id, customer_id=cust.id, fixed_price=nio(price)))

        # --- Caja abierta hoy (si no hay una) para que el POS funcione de inmediato ---
        open_register = (await db.execute(
            select(CashRegister).where(CashRegister.status == CashRegisterStatus.ABIERTA)
        )).scalars().first()
        if open_register is None:
            open_register = CashRegister(
                opened_by_id=demo_users["cajero1"].id, status=CashRegisterStatus.ABIERTA,
                opening_amount=nio("50.00"), opened_at=days_ago(0, 8), notes="DEMO caja del dia",
            )
            db.add(open_register)
            await db.flush()

        # --- Eventos historicos (compras + ventas). Guard de idempotencia. ---
        already_seeded = (await db.execute(
            select(Transaction).where(Transaction.document_number == "OC-00001")
        )).scalar_one_or_none()
        if already_seeded is not None:
            await db.commit()
            print("El historial demo ya existe (OC-00001); solo se aseguro el catalogo.")
            return

        cashier = demo_users["cajero1"]

        def kardex(code: str, mtype: MovementType, qty: Decimal, unit_cost: Decimal,
                   when: datetime, ref_type: str, ref_id=None, notes: str | None = None) -> None:
            balances[code] += qty
            db.add(Kardex(
                inventory_id=inventories[code].id, product_id=products[code].id, warehouse_id=wh.id,
                movement_type=mtype, quantity=abs(qty), unit_cost=unit_cost, balance_after=balances[code],
                user_id=admin.id, reference_type=ref_type, reference_id=ref_id, notes=notes, created_at=when,
            ))

        # OC-00001: carga inicial de inventario (dia -35).
        purchase1 = Transaction(
            transaction_type=TransactionType.COMPRA, status=TransactionStatus.COMPLETADA,
            document_number="OC-00001", supplier_id=prov1.id, warehouse_id=wh.id, user_id=admin.id,
            subtotal=Decimal(0), discount=Decimal(0), tax=Decimal(0), total=Decimal(0),
            notes="DEMO Carga inicial de inventario", created_at=days_ago(35, 9),
        )
        db.add(purchase1)
        await db.flush()
        p1_total = Decimal(0)
        for code, name, category, brand, unit, cost, initial_qty, min_stock in PRODUCTS:
            if initial_qty <= 0:
                continue
            cost_d = nio(cost)
            qty_d = Decimal(initial_qty)
            sub = qty_d * cost_d
            p1_total += sub
            db.add(TransactionItem(transaction_id=purchase1.id, product_id=products[code].id,
                                   quantity=qty_d, unit_cost=cost_d, unit_price=cost_d, subtotal=sub))
            kardex(code, MovementType.ENTRADA_COMPRA, qty_d, cost_d, days_ago(35, 9), "transaction", purchase1.id)
        purchase1.subtotal = purchase1.total = p1_total

        # OC-00002: reabastecimiento (dia -12) con nuevo costo -> recalculo de CPP.
        purchase2 = Transaction(
            transaction_type=TransactionType.COMPRA, status=TransactionStatus.COMPLETADA,
            document_number="OC-00002", supplier_id=prov2.id, warehouse_id=wh.id, user_id=admin.id,
            subtotal=Decimal(0), discount=Decimal(0), tax=Decimal(0), total=Decimal(0),
            notes="DEMO Reabastecimiento con recalculo de CPP", created_at=days_ago(12, 11),
        )
        db.add(purchase2)
        await db.flush()
        p2_total = Decimal(0)
        for code, qty, cost in RESTOCK:
            product = products[code]
            prev_cost = product.base_cost
            qty_d, cost_d = Decimal(qty), nio(cost)
            # CPP = (stock_viejo * costo_viejo + cantidad_nueva * costo_nuevo) / stock_total
            new_cpp = ((balances[code] * prev_cost) + (qty_d * cost_d)) / (balances[code] + qty_d)
            new_cpp = new_cpp.quantize(Decimal("0.0001"))
            sub = qty_d * cost_d
            p2_total += sub
            db.add(TransactionItem(transaction_id=purchase2.id, product_id=product.id,
                                   quantity=qty_d, unit_cost=cost_d, unit_price=cost_d, subtotal=sub))
            kardex(code, MovementType.ENTRADA_COMPRA, qty_d, new_cpp, days_ago(12, 11), "transaction", purchase2.id)
            db.add(PriceHistory(product_id=product.id, changed_by_id=admin.id, field_changed="base_cost",
                                previous_value=prev_cost, new_value=new_cpp,
                                reason="Recepcion OC-00002 (Costo Promedio Ponderado)", created_at=days_ago(12, 11)))
            product.base_cost = new_cpp
        purchase2.subtotal = purchase2.total = p2_total

        # Cajas cerradas por cada dia con ventas, con arqueo (expected/counted/difference).
        registers: dict[int, CashRegister] = {0: open_register}
        for day in (10, 8, 6, 3, 2, 1):
            reg = CashRegister(
                opened_by_id=cashier.id, closed_by_id=cashier.id, status=CashRegisterStatus.CERRADA,
                opening_amount=nio("50.00"), opened_at=days_ago(day, 8), closed_at=days_ago(day, 19),
                notes=f"DEMO cierre dia -{day}", created_at=days_ago(day, 8),
            )
            db.add(reg)
            await db.flush()
            registers[day] = reg

        # Ventas: deducen inventario con Kardex; la anulada lo revierte.
        for doc, day, cust_key, items, payments, status in SALES:
            total = sum(Decimal(qty) * nio(price) for _, qty, price in items)
            sale = Transaction(
                transaction_type=TransactionType.VENTA, document_type=SalesDocumentType.VENTA,
                status=TransactionStatus.ANULADA if status == "anulada" else TransactionStatus.COMPLETADA,
                document_number=doc, customer_id=customers[cust_key].id, warehouse_id=wh.id,
                cash_register_id=registers[day].id, user_id=cashier.id,
                subtotal=total, discount=Decimal(0), tax=Decimal(0), total=total,
                notes="DEMO venta anulada (devolucion del cliente)" if status == "anulada" else "DEMO venta",
                created_at=days_ago(day, 11),
            )
            db.add(sale)
            await db.flush()
            for code, qty, price in items:
                qty_d, price_d = Decimal(qty), nio(price)
                db.add(TransactionItem(transaction_id=sale.id, product_id=products[code].id, quantity=qty_d,
                                       unit_cost=products[code].base_cost, unit_price=price_d, subtotal=qty_d * price_d))
                kardex(code, MovementType.SALIDA_VENTA, -qty_d, products[code].base_cost,
                       days_ago(day, 11), "transaction", sale.id)
                if status == "anulada":
                    kardex(code, MovementType.DEVOLUCION_CLIENTE, qty_d, products[code].base_cost,
                           days_ago(day, 17), "transaction", sale.id, f"Reversion por anulacion {doc}")
            for method, amount in payments:
                db.add(Payment(transaction_id=sale.id, method=PAY_METHOD[method], amount=nio(amount),
                               created_at=days_ago(day, 11)))

        # Remisiones: deducen inventario, sin pagos ni caja.
        for doc, day, cust_key, items in REMISSIONS:
            total = sum(Decimal(qty) * nio(price) for _, qty, price in items)
            rem = Transaction(
                transaction_type=TransactionType.VENTA, document_type=SalesDocumentType.REMISION,
                status=TransactionStatus.COMPLETADA, document_number=doc, customer_id=customers[cust_key].id,
                warehouse_id=wh.id, user_id=cashier.id, subtotal=total, discount=Decimal(0), tax=Decimal(0),
                total=total, notes="DEMO nota de remision (entrega en obra)", created_at=days_ago(day, 13),
            )
            db.add(rem)
            await db.flush()
            for code, qty, price in items:
                qty_d, price_d = Decimal(qty), nio(price)
                db.add(TransactionItem(transaction_id=rem.id, product_id=products[code].id, quantity=qty_d,
                                       unit_cost=products[code].base_cost, unit_price=price_d, subtotal=qty_d * price_d))
                kardex(code, MovementType.SALIDA_VENTA, -qty_d, products[code].base_cost,
                       days_ago(day, 13), "transaction", rem.id)

        # Proformas: cotizaciones sin impacto en inventario ni caja.
        for doc, day, cust_key, items in PROFORMAS:
            total = sum(Decimal(qty) * nio(price) for _, qty, price in items)
            pro = Transaction(
                transaction_type=TransactionType.VENTA, document_type=SalesDocumentType.PROFORMA,
                status=TransactionStatus.COMPLETADA, document_number=doc, customer_id=customers[cust_key].id,
                warehouse_id=wh.id, user_id=cashier.id, subtotal=total, discount=Decimal(0), tax=Decimal(0),
                total=total, notes="DEMO cotizacion enviada al cliente", created_at=days_ago(day, 16),
            )
            db.add(pro)
            await db.flush()
            for code, qty, price in items:
                qty_d, price_d = Decimal(qty), nio(price)
                db.add(TransactionItem(transaction_id=pro.id, product_id=products[code].id, quantity=qty_d,
                                       unit_cost=products[code].base_cost, unit_price=price_d, subtotal=qty_d * price_d))

        # Movimientos manuales de caja (ingresos/egresos).
        movements_by_day: dict[int, Decimal] = {}
        for day, mtype, amount, concept in CASH_MOVEMENTS:
            db.add(CashMovement(cash_register_id=registers[day].id, user_id=cashier.id, movement_type=mtype,
                                amount=nio(amount), concept=concept, created_at=days_ago(day, 14)))
            movements_by_day[day] = movements_by_day.get(day, Decimal(0)) + (
                nio(amount) if mtype == CashMovementType.INGRESO else -nio(amount)
            )

        # Arqueo de cada caja cerrada: esperado = apertura + efectivo de ventas
        # completadas + movimientos; contado con pequena diferencia en algunos dias.
        # Diferencias de arqueo en valores literales NIO (sobrante/faltante de caja).
        counted_override = {10: Decimal("5.00"), 6: Decimal("-5.00")}
        cash_sales_by_day: dict[int, Decimal] = {}
        for doc, day, cust_key, items, payments, status in SALES:
            if status == "anulada":
                continue
            cash_sales_by_day[day] = cash_sales_by_day.get(day, Decimal(0)) + sum(
                nio(amount) for method, amount in payments if method == "efectivo"
            )
        for day, reg in registers.items():
            if day == 0:
                continue
            expected = reg.opening_amount + cash_sales_by_day.get(day, Decimal(0)) + movements_by_day.get(day, Decimal(0))
            diff = counted_override.get(day, Decimal(0))
            reg.expected_amount = expected
            reg.counted_amount = expected + diff
            reg.difference = diff

        # Reflejar saldos finales calculados en las filas de Inventory.
        for code, inv in inventories.items():
            inv.quantity = balances[code]

        # Bitacora demo.
        audit_entries = [
            ("crear", "product", "Alta de catalogo inicial (21 productos)", 35),
            ("actualizar", "product", "Recalculo de CPP tras OC-00002", 12),
            ("abrir", "cash_register", "Apertura de caja con C$1,831.22", 10),
            ("crear", "transaction", "Venta V-00003 a Construcciones Andina", 8),
            ("cerrar", "cash_register", "Cierre de caja, diferencia C$-5.00", 6),
            ("anular", "transaction", "Anulacion de V-00010 (devolucion)", 2),
            ("abrir", "cash_register", "Apertura de caja del dia", 0),
            ("crear", "transaction", "Venta V-00014 a Ferreteria El Tornillo", 0),
        ]
        for action, entity, detail, day in audit_entries:
            db.add(AuditLog(user_id=admin.id, action=action, entity=entity, detail=detail, created_at=days_ago(day, 12)))

        await db.commit()
        print("Dataset demo completo: catalogo, precios, actores, compras (CPP), ventas, caja y auditoria.")


if __name__ == "__main__":
    asyncio.run(main())

