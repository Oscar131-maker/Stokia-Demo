import asyncio
from decimal import Decimal

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.models.category import Category
from app.models.inventory import Inventory, Warehouse
from app.models.product import Product
from app.models.user import User


SEED_DATA = [
    {
        "category": "Herramientas manuales",
        "code": "HERR-001",
        "name": "Martillo de uña 16 oz",
        "brand": "Truper",
        "unit": "UND",
        "cost": Decimal("8.50"),
        "qty": Decimal("50"),
    },
    {
        "category": "Herramientas electricas",
        "code": "HELE-001",
        "name": "Taladro percutor 1/2 pulg 750W",
        "brand": "Bosch",
        "unit": "UND",
        "cost": Decimal("120.00"),
        "qty": Decimal("15"),
    },
    {
        "category": "Tornillos",
        "code": "TORN-001",
        "name": "Tornillo autorroscante 8 x 1 pulg caja 100",
        "brand": "Genérico",
        "unit": "CJA",
        "cost": Decimal("3.50"),
        "qty": Decimal("100"),
    },
    {
        "category": "Clavos",
        "code": "CLAV-001",
        "name": "Clavo para concreto 2 pulg caja 50",
        "brand": "Genérico",
        "unit": "CJA",
        "cost": Decimal("2.80"),
        "qty": Decimal("80"),
    },
    {
        "category": "Pinturas",
        "code": "PINT-001",
        "name": "Pintura látex blanco 1 gal",
        "brand": "Sur",
        "unit": "GAL",
        "cost": Decimal("25.00"),
        "qty": Decimal("30"),
    },
    {
        "category": "Impermeabilizantes",
        "code": "IMPE-001",
        "name": "Impermeabilizante 5 gal verde",
        "brand": "Duralita",
        "unit": "GAL",
        "cost": Decimal("45.00"),
        "qty": Decimal("20"),
    },
    {
        "category": "Plomeria",
        "code": "PLOM-001",
        "name": "Llave de paso 1/2 pulg",
        "brand": "Pavco",
        "unit": "UND",
        "cost": Decimal("6.50"),
        "qty": Decimal("40"),
    },
    {
        "category": "Electricidad",
        "code": "ELEC-001",
        "name": "Cable THW 12 AWG rojo metro",
        "brand": "Suram",
        "unit": "MTR",
        "cost": Decimal("0.85"),
        "qty": Decimal("500"),
    },
    {
        "category": "Iluminacion",
        "code": "ILUM-001",
        "name": "Foco LED 9W luz blanca",
        "brand": "Philips",
        "unit": "UND",
        "cost": Decimal("4.20"),
        "qty": Decimal("100"),
    },
    {
        "category": "Seguridad",
        "code": "SEGU-001",
        "name": "Guantes de cuero para soldar",
        "brand": "Toolcraft",
        "unit": "PAR",
        "cost": Decimal("9.00"),
        "qty": Decimal("25"),
    },
    {
        "category": "Cerrajeria",
        "code": "CERR-001",
        "name": "Cerradura para puerta 2 vueltas",
        "brand": "Yale",
        "unit": "UND",
        "cost": Decimal("32.00"),
        "qty": Decimal("18"),
    },
    {
        "category": "Materiales de construccion",
        "code": "CONS-001",
        "name": "Cemento Portland 50 kg",
        "brand": "Holcim",
        "unit": "SAC",
        "cost": Decimal("9.50"),
        "qty": Decimal("60"),
    },
    {
        "category": "Maderas",
        "code": "MADE-001",
        "name": "Tabla de pino 1x8x12 pies",
        "brand": "Maderas del valle",
        "unit": "UND",
        "cost": Decimal("18.00"),
        "qty": Decimal("70"),
    },
    {
        "category": "Aceros",
        "code": "ACERO-001",
        "name": "Angulo de acero 1x1/8 6 m",
        "brand": "Genérico",
        "unit": "UND",
        "cost": Decimal("28.00"),
        "qty": Decimal("35"),
    },
    {
        "category": "Abrasivos",
        "code": "ABRA-001",
        "name": "Disco de corte 4 1/2 pulg",
        "brand": "Bosch",
        "unit": "UND",
        "cost": Decimal("2.40"),
        "qty": Decimal("120"),
    },
    {
        "category": "Lubricantes",
        "code": "LUBR-001",
        "name": "Aceite lubricante 20W-50 1L",
        "brand": "Mobil",
        "unit": "LT",
        "cost": Decimal("7.50"),
        "qty": Decimal("45"),
    },
    {
        "category": "Limpieza",
        "code": "LIMP-001",
        "name": "Escoba industrial cerdas duras",
        "brand": "Condor",
        "unit": "UND",
        "cost": Decimal("5.50"),
        "qty": Decimal("30"),
    },
    {
        "category": "Medicion",
        "code": "MEDI-001",
        "name": "Cinta metrica 5 m",
        "brand": "Stanley",
        "unit": "UND",
        "cost": Decimal("6.00"),
        "qty": Decimal("40"),
    },
    {
        "category": "Adhesivos",
        "code": "ADHE-001",
        "name": "Sello acrilico 300 ml blanco",
        "brand": "Silicona",
        "unit": "UND",
        "cost": Decimal("3.20"),
        "qty": Decimal("90"),
    },
    {
        "category": "Jardin",
        "code": "JARD-001",
        "name": "Manguera 1/2 pulg 20 m",
        "brand": "Truper",
        "unit": "UND",
        "cost": Decimal("22.00"),
        "qty": Decimal("22"),
    },
]


async def main() -> None:
    async with AsyncSessionLocal() as db:
        admin = (await db.execute(select(User).where(User.username == "admin"))).scalar_one()

        warehouse = (await db.execute(select(Warehouse).where(Warehouse.code == "PRINCIPAL"))).scalar_one_or_none()
        if warehouse is None:
            warehouse = Warehouse(code="PRINCIPAL", name="Bodega Principal", address="Av. Principal 123")
            db.add(warehouse)
            await db.flush()

        for item in SEED_DATA:
            category = (await db.execute(select(Category).where(Category.name == item["category"]))).scalar_one_or_none()
            if category is None:
                category = Category(name=item["category"], active=True)
                db.add(category)
                await db.flush()

            existing = (await db.execute(select(Product).where(Product.code == item["code"]))).scalar_one_or_none()
            if existing is not None:
                continue

            product = Product(
                code=item["code"],
                name=item["name"],
                category=item["category"],
                brand=item["brand"],
                unit_of_measure=item["unit"],
                base_cost=item["cost"],
            )
            db.add(product)
            await db.flush()

            inventory = Inventory(
                product_id=product.id,
                warehouse_id=warehouse.id,
                quantity=item["qty"],
                min_stock=Decimal("10"),
            )
            db.add(inventory)

        await db.commit()
        print(f"{len(SEED_DATA)} categorias y productos de prueba creados correctamente.")


if __name__ == "__main__":
    asyncio.run(main())
