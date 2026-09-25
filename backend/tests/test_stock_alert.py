import pytest
from app.utils.stock import evaluate_stock_alert


@pytest.mark.parametrize(
    "quantity, min_stock, expected",
    [
        (10, 5, "ok"),
        (5, 5, "alerta_minimo"),
        (3, 5, "alerta_minimo"),
        (0, 5, "agotado"),
        (0, 0, "agotado"),
        (1, 0, "ok"),
    ],
)
def test_evaluate_stock_alert(quantity, min_stock, expected):
    assert evaluate_stock_alert(quantity, min_stock) == expected
