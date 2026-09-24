"""Alertas asincronas de negocio.

Fase 2 - requisito 'Flujo de Alertas de Stock': despues de cada deduccion de
inventario se evalua el saldo y, si saldo <= stock minimo, se emite una alerta
de forma asincrona (no bloqueante para la respuesta HTTP de la venta).

Esta implementacion usa logging como canal de salida. Esta aislado en su propia
funcion para poder sustituirlo mas adelante por un canal real (websocket al
dashboard, email, notificacion push) sin tocar la logica de negocio que lo invoca.
"""

import logging
import uuid
from decimal import Decimal

logger = logging.getLogger("kepler.alerts")


async def notify_low_stock(product_id: uuid.UUID, warehouse_id: uuid.UUID, current_qty: Decimal, min_stock: Decimal) -> None:
    logger.warning(
        "ALERTA DE STOCK BAJO: producto=%s bodega=%s existencia=%s minimo=%s",
        product_id,
        warehouse_id,
        current_qty,
        min_stock,
    )
