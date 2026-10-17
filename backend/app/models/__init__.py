"""Registro central de todos los modelos ORM.

Importar este paquete garantiza que todas las clases queden registradas en
Base.metadata, lo cual es indispensable para que Alembic autogenere las
migraciones correctamente (autogenerate compara Base.metadata contra la DB real).
"""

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

__all__ = [
    "Customer",
    "CustomerType",
    "Supplier",
    "Category",
    "Inventory",
    "Kardex",
    "MovementType",
    "Warehouse",
    "CustomerSpecialPrice",
    "PriceHistory",
    "PriceList",
    "Product",
    "ProductPrice",
    "CashMovement",
    "CashMovementType",
    "CashRegister",
    "CashRegisterStatus",
    "Payment",
    "PaymentMethod",
    "SalesDocumentType",
    "Transaction",
    "TransactionItem",
    "TransactionStatus",
    "TransactionType",
    "Role",
    "RoleName",
    "AuditLog",
    "User",
]
