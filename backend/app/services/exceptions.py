import uuid
from decimal import Decimal


class BusinessRuleError(Exception):
    """Error de regla de negocio (400): la operacion se rechaza y se hace rollback."""


class InsufficientStockError(BusinessRuleError):
    def __init__(self, product_id: uuid.UUID, warehouse_id: uuid.UUID, available: Decimal, requested: Decimal):
        self.product_id = product_id
        self.warehouse_id = warehouse_id
        self.available = available
        self.requested = requested
        super().__init__(
            f"Existencia insuficiente para el producto {product_id} en la bodega {warehouse_id}: "
            f"disponible={available}, solicitado={requested}"
        )


class CashRegisterClosedError(BusinessRuleError):
    def __init__(self, message: str = "No hay una caja abierta para el usuario actual"):
        super().__init__(message)


class CashRegisterAlreadyOpenError(BusinessRuleError):
    def __init__(self, message: str = "Ya existe una caja abierta para este usuario"):
        super().__init__(message)


class InvalidPaymentAmountError(BusinessRuleError):
    def __init__(self, message: str = "La suma de los pagos no coincide con el total de la venta"):
        super().__init__(message)
