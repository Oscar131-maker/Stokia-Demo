"""conversion de moneda USD -> NIO (cordobas)

Migracion de DATOS (no de esquema): multiplica todas las columnas monetarias
por la tasa de cambio para convertir los valores existentes de dolares a
cordobas nicaraguenses (NIO). Columnas Numeric(14,4) redondean a 4 decimales.

La tasa se declara una sola vez abajo (RATE); ajustar si el cliente usa una
tasa de cambio distinta antes de desplegar.

Revision ID: b7e2c3a1f901
Revises: a8c4f2d91b07
Create Date: 2026-11-20 16:00:00.000000

"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b7e2c3a1f901"
down_revision: Union[str, None] = "a8c4f2d91b07"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Tasa de cambio USD -> NIO (referencia Banco Central de Nicaragua).
RATE = 36.6243

# (tabla, columnas_monetarias) - toda columna que representa dinero.
MONEY_COLUMNS = [
    ("products", ["base_cost"]),
    ("product_prices", ["fixed_price"]),
    ("customer_special_prices", ["fixed_price"]),
    ("price_history", ["previous_value", "new_value"]),
    ("transactions", ["subtotal", "discount", "tax", "total"]),
    ("transaction_items", ["unit_cost", "unit_price", "discount", "subtotal"]),
    ("payments", ["amount"]),
    ("cash_registers", ["opening_amount", "expected_amount", "counted_amount", "difference"]),
    ("cash_movements", ["amount"]),
    ("kardex", ["unit_cost"]),
]


def _scale(factor: float) -> None:
    # Sin WHERE: NULL * factor = NULL, asi que las filas vacias quedan intactas
    # y ningun valor parcial se salta (price_history permite previous_value NULL).
    for table, columns in MONEY_COLUMNS:
        assignments = ", ".join(
            f"{col} = ROUND({col} * {factor}, 4)" for col in columns
        )
        op.execute(f"UPDATE {table} SET {assignments}")


def upgrade() -> None:
    _scale(RATE)


def downgrade() -> None:
    _scale(1 / RATE)
