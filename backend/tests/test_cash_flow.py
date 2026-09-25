from decimal import Decimal


def test_caja_flujo_completo(client, admin_headers):
    """Abre caja, registra ingreso y egreso, y cierra con arqueo exacto."""
    # Abrir caja con $100
    r = client.post("/api/v1/cash-registers/open", json={"opening_amount": "100.00"}, headers=admin_headers)
    assert r.status_code == 201
    register = r.json()
    assert register["status"] == "abierta"
    assert Decimal(register["opening_amount"]) == Decimal("100.00")

    # Registrar ingreso de $25
    r = client.post(
        f"/api/v1/cash-registers/{register['id']}/movements",
        json={"movement_type": "ingreso", "amount": "25.00", "concept": "Pago de flete"},
        headers=admin_headers,
    )
    assert r.status_code == 201
    assert Decimal(r.json()["amount"]) == Decimal("25.00")

    # Registrar egreso de $10
    r = client.post(
        f"/api/v1/cash-registers/{register['id']}/movements",
        json={"movement_type": "egreso", "amount": "10.00", "concept": "Gastos varios"},
        headers=admin_headers,
    )
    assert r.status_code == 201
    assert Decimal(r.json()["amount"]) == Decimal("10.00")

    # Cerrar caja contando $115 (100 + 25 - 10)
    r = client.post(
        f"/api/v1/cash-registers/{register['id']}/close",
        json={"counted_amount": "115.00"},
        headers=admin_headers,
    )
    assert r.status_code == 200
    closed = r.json()
    assert closed["status"] == "cerrada"
    assert Decimal(closed["expected_amount"]) == Decimal("115.00")
    assert Decimal(closed["counted_amount"]) == Decimal("115.00")
    assert Decimal(closed["difference"]) == Decimal("0.00")
