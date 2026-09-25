from decimal import Decimal


def evaluate_stock_alert(quantity: Decimal | int, min_stock: Decimal | int) -> str:
    if quantity <= 0:
        return "agotado"
    if quantity <= min_stock:
        return "alerta_minimo"
    return "ok"
