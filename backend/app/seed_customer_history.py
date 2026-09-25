import asyncio
import random
import uuid
from datetime import datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import AsyncSessionLocal
from app.models.actors import Customer
from app.models.product import Product
from app.models.transaction import (
    Payment,
    PaymentMethod,
    SalesDocumentType,
    Transaction,
    TransactionItem,
    TransactionStatus,
    TransactionType,
)
from app.models.user import User
from app.models.inventory import Warehouse


def _random_date(base: datetime, days_back: int = 365) -> datetime:
    offset = timedelta(days=random.randint(0, days_back), hours=random.randint(8, 20), minutes=random.randint(0, 59))
    return base - offset


async def main() -> None:
    async with AsyncSessionLocal() as db:
        customers = list((await db.execute(select(Customer).where(Customer.active.is_(True)))).scalars().all())
        products = list((await db.execute(select(Product).where(Product.active.is_(True)))).scalars().all())
        warehouses = list((await db.execute(select(Warehouse).where(Warehouse.active.is_(True)))).scalars().all())
        admin = (await db.execute(select(User).where(User.username == "admin").limit(1))).scalar_one_or_none()

        if not customers or not products or not warehouses:
            print("Faltan clientes, productos o bodegas. No se genero historial.")
            return

        now = datetime.utcnow()
        user_id = admin.id if admin else uuid.uuid4()
        base_price = Decimal("15.00")

        for idx, customer in enumerate(customers, start=1):
            num_sales = random.randint(2, 5)
            for sale_num in range(num_sales):
                sale_date = _random_date(now)
                warehouse = random.choice(warehouses)
                num_items = random.randint(1, 4)
                chosen_products = random.sample(products, min(num_items, len(products)))

                items: list[TransactionItem] = []
                subtotal = Decimal("0")
                for p in chosen_products:
                    qty = Decimal(str(random.randint(1, 10)))
                    unit_price = base_price + Decimal(str(random.randint(1, 50)))
                    item_subtotal = qty * unit_price
                    subtotal += item_subtotal
                    items.append(
                        TransactionItem(
                            id=uuid.uuid4(),
                            product_id=p.id,
                            quantity=qty,
                            unit_cost=p.base_cost,
                            unit_price=unit_price,
                            discount=Decimal("0"),
                            subtotal=item_subtotal,
                        )
                    )

                tax = Decimal("0")
                discount = Decimal("0")
                total = subtotal + tax - discount

                transaction = Transaction(
                    id=uuid.uuid4(),
                    transaction_type=TransactionType.VENTA,
                    document_type=SalesDocumentType.VENTA,
                    status=TransactionStatus.COMPLETADA,
                    document_number=f"V-{idx:03}-{sale_num+1:02}-{uuid.uuid4().hex[:4].upper()}",
                    customer_id=customer.id,
                    warehouse_id=warehouse.id,
                    user_id=user_id,
                    subtotal=subtotal,
                    discount=discount,
                    tax=tax,
                    total=total,
                    notes=f"Venta de historial {idx}-{sale_num+1}",
                    created_at=sale_date,
                    updated_at=sale_date,
                )
                db.add(transaction)
                await db.flush()

                for item in items:
                    item.transaction_id = transaction.id
                    db.add(item)

                db.add(
                    Payment(
                        id=uuid.uuid4(),
                        transaction_id=transaction.id,
                        method=PaymentMethod.EFECTIVO,
                        amount=total,
                        reference=None,
                        created_at=sale_date,
                    )
                )

        await db.commit()
        print(f"Se generaron historiales para {len(customers)} clientes.")


if __name__ == "__main__":
    asyncio.run(main())
