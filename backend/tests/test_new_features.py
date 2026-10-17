"""Tests de los modulos agregados en la fase de cierre de gaps:
kardex, anulacion de documentos, precios especiales, historial de precios,
historial de compras por proveedor, historial de caja, reportes y auditoria.
"""

import uuid
from decimal import Decimal


def _supplier(client, headers):
    r = client.post(
        "/api/v1/suppliers",
        json={"business_name": f"Prov {uuid.uuid4().hex[:6]}", "tax_id": f"RUC{uuid.uuid4().hex[:10]}"},
        headers=headers,
    )
    assert r.status_code == 201
    return r.json()


def _customer(client, headers):
    r = client.post(
        "/api/v1/customers",
        json={"business_name": f"Cli {uuid.uuid4().hex[:6]}", "tax_id": f"RUC{uuid.uuid4().hex[:10]}"},
        headers=headers,
    )
    assert r.status_code == 201
    return r.json()


def _add_stock(client, headers, product_id, warehouse_id, qty):
    r = client.post(
        "/api/v1/warehouses/inventory/adjustments",
        json={
            "product_id": product_id,
            "warehouse_id": warehouse_id,
            "quantity": str(qty),
            "positive": True,
        },
        headers=headers,
    )
    assert r.status_code == 201


def _open_cash(client, headers):
    r = client.post("/api/v1/cash-registers/open", json={"opening_amount": "50.00"}, headers=headers)
    assert r.status_code == 201
    return r.json()


def _sell(client, headers, warehouse_id, product_id, qty, price="10.00", method="efectivo", customer_id=None):
    total = (Decimal(qty) * Decimal(price)).quantize(Decimal("0.0001"))
    payload = {
        "document_type": "venta",
        "warehouse_id": warehouse_id,
        "items": [{"product_id": product_id, "quantity": str(qty), "unit_price": price}],
        "payments": [{"method": method, "amount": str(total)}],
    }
    if customer_id:
        payload["customer_id"] = customer_id
    r = client.post("/api/v1/sales", json=payload, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def _buy(client, headers, supplier_id, warehouse_id, product_id, qty, cost):
    r = client.post(
        "/api/v1/purchases",
        json={
            "supplier_id": supplier_id,
            "warehouse_id": warehouse_id,
            "items": [{"product_id": product_id, "quantity": str(qty), "unit_cost": str(cost)}],
        },
        headers=headers,
    )
    assert r.status_code == 201, r.text
    return r.json()


class TestKardex:
    def test_kdx01_kardex_lists_movements(self, client, admin_headers, fresh_warehouse, fresh_product):
        _add_stock(client, admin_headers, fresh_product["id"], fresh_warehouse["id"], 10)
        _sell_setup = _open_cash(client, admin_headers)
        _sell(client, admin_headers, fresh_warehouse["id"], fresh_product["id"], 3)

        r = client.get(f"/api/v1/products/{fresh_product['id']}/kardex", headers=admin_headers)
        assert r.status_code == 200
        entries = r.json()
        types = {e["movement_type"] for e in entries}
        assert "ajuste_positivo" in types
        assert "salida_venta" in types
        # El kardex trae bodega y usuario enriquecidos
        assert entries[0]["warehouse"]["name"]
        assert entries[0]["balance_after"] is not None

    def test_kdx02_kardex_filter_by_type(self, client, admin_headers, fresh_warehouse, fresh_product):
        _add_stock(client, admin_headers, fresh_product["id"], fresh_warehouse["id"], 5)
        r = client.get(
            f"/api/v1/products/{fresh_product['id']}/kardex",
            params={"movement_type": "salida_venta"},
            headers=admin_headers,
        )
        assert r.status_code == 200
        assert all(e["movement_type"] == "salida_venta" for e in r.json())


class TestVoidSale:
    def test_vd01_void_sale_reverts_stock(self, client, admin_headers, fresh_warehouse, fresh_product):
        _add_stock(client, admin_headers, fresh_product["id"], fresh_warehouse["id"], 10)
        _open_cash(client, admin_headers)
        sale = _sell(client, admin_headers, fresh_warehouse["id"], fresh_product["id"], 4)

        r = client.post(f"/api/v1/sales/{sale['id']}/void", headers=admin_headers)
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "anulada"

        # Correlacion: stock restaurado a 10 y kardex tiene la devolucion
        r = client.get(f"/api/v1/warehouses/{fresh_warehouse['id']}/inventory", headers=admin_headers)
        item = next(i for i in r.json() if i["product_id"] == fresh_product["id"])
        assert Decimal(item["quantity"]) == Decimal("10")

        r = client.get(f"/api/v1/products/{fresh_product['id']}/kardex", headers=admin_headers)
        assert any(e["movement_type"] == "devolucion_cliente" for e in r.json())

    def test_vd02_void_sale_twice_rejected(self, client, admin_headers, fresh_warehouse, fresh_product):
        _add_stock(client, admin_headers, fresh_product["id"], fresh_warehouse["id"], 5)
        _open_cash(client, admin_headers)
        sale = _sell(client, admin_headers, fresh_warehouse["id"], fresh_product["id"], 1)
        client.post(f"/api/v1/sales/{sale['id']}/void", headers=admin_headers)
        r = client.post(f"/api/v1/sales/{sale['id']}/void", headers=admin_headers)
        assert r.status_code == 400

    def test_vd03_document_numbering(self, client, admin_headers, fresh_warehouse, fresh_product):
        _add_stock(client, admin_headers, fresh_product["id"], fresh_warehouse["id"], 5)
        _open_cash(client, admin_headers)
        sale = _sell(client, admin_headers, fresh_warehouse["id"], fresh_product["id"], 1)
        assert sale["document_number"] and sale["document_number"].startswith("V-")


class TestSpecialPrices:
    def test_sp01_crud_special_price(self, client, admin_headers, fresh_product):
        customer = _customer(client, admin_headers)
        r = client.post(
            "/api/v1/products/special-prices",
            json={
                "product_id": fresh_product["id"],
                "customer_id": customer["id"],
                "fixed_price": "7.50",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201, r.text
        special = r.json()
        assert Decimal(special["fixed_price"]) == Decimal("7.50")

        r = client.get(f"/api/v1/products/{fresh_product['id']}/special-prices", headers=admin_headers)
        assert r.status_code == 200
        assert any(sp["customer_id"] == customer["id"] for sp in r.json())

        r = client.delete(f"/api/v1/products/special-prices/{special['id']}", headers=admin_headers)
        assert r.status_code in (200, 204)

        r = client.get(f"/api/v1/products/{fresh_product['id']}/special-prices", headers=admin_headers)
        assert not any(sp["id"] == special["id"] for sp in r.json())


class TestPriceHistory:
    def test_ph01_price_change_is_logged(self, client, admin_headers, fresh_product):
        r = client.post(
            "/api/v1/price-lists",
            json={"name": f"Lista-{uuid.uuid4().hex[:6]}"},
            headers=admin_headers,
        )
        price_list = r.json()
        r = client.post(
            "/api/v1/products/prices",
            json={
                "product_id": fresh_product["id"],
                "price_list_id": price_list["id"],
                "profit_margin_percent": "20.00",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201
        product_price = r.json()

        r = client.patch(
            f"/api/v1/products/prices/{product_price['id']}",
            json={"profit_margin_percent": "35.00", "reason": "ajuste de margen"},
            headers=admin_headers,
        )
        assert r.status_code == 200

        r = client.get(f"/api/v1/products/{fresh_product['id']}/price-history", headers=admin_headers)
        assert r.status_code == 200
        history = r.json()
        assert len(history) >= 1
        assert any(h["field_changed"] == "profit_margin_percent" for h in history)


class TestSupplierHistory:
    def test_sup01_purchases_costs_and_comparison(self, client, admin_headers, fresh_warehouse, fresh_product):
        s1 = _supplier(client, admin_headers)
        s2 = _supplier(client, admin_headers)
        _buy(client, admin_headers, s1["id"], fresh_warehouse["id"], fresh_product["id"], 10, "10.00")
        _buy(client, admin_headers, s2["id"], fresh_warehouse["id"], fresh_product["id"], 5, "14.00")

        r = client.get(f"/api/v1/suppliers/{s1['id']}/purchases", headers=admin_headers)
        assert r.status_code == 200
        assert len(r.json()) == 1
        assert r.json()[0]["supplier"]["id"] == s1["id"]

        r = client.get(f"/api/v1/suppliers/{s2['id']}/costs", headers=admin_headers)
        assert r.status_code == 200
        row = next(c for c in r.json() if c["product_id"] == fresh_product["id"])
        assert Decimal(row["last_cost"]) == Decimal("14.00")

        r = client.get(f"/api/v1/suppliers/cost-comparison/{fresh_product['id']}", headers=admin_headers)
        assert r.status_code == 200
        rows = r.json()
        assert len(rows) == 2
        by_supplier = {x["supplier_id"]: x for x in rows}
        assert Decimal(by_supplier[s1["id"]]["avg_cost"]) == Decimal("10.00")
        assert Decimal(by_supplier[s2["id"]]["avg_cost"]) == Decimal("14.00")

    def test_sup02_purchases_listed(self, client, admin_headers, fresh_warehouse, fresh_product):
        supplier = _supplier(client, admin_headers)
        _buy(client, admin_headers, supplier["id"], fresh_warehouse["id"], fresh_product["id"], 2, "9.00")
        r = client.get(
            "/api/v1/purchases",
            params={"supplier_id": supplier["id"]},
            headers=admin_headers,
        )
        assert r.status_code == 200
        assert len(r.json()) == 1
        assert r.json()[0]["warehouse"]["id"] == fresh_warehouse["id"]


class TestCashHistory:
    def test_csh_hist01_registers_and_movements(self, client, admin_headers):
        reg = _open_cash(client, admin_headers)
        r = client.post(
            f"/api/v1/cash-registers/{reg['id']}/movements",
            json={"movement_type": "ingreso", "amount": "25.00", "concept": "flete"},
            headers=admin_headers,
        )
        assert r.status_code == 201
        client.post(
            f"/api/v1/cash-registers/{reg['id']}/close",
            json={"counted_amount": "75.00"},
            headers=admin_headers,
        )

        r = client.get("/api/v1/cash-registers/history", headers=admin_headers)
        assert r.status_code == 200
        closed = next(x for x in r.json() if x["id"] == reg["id"])
        assert Decimal(closed["expected_amount"]) == Decimal("75.00")
        assert Decimal(closed["difference"]) == Decimal("0")
        assert closed["opened_by"] is not None

        r = client.get(f"/api/v1/cash-registers/{reg['id']}/movements", headers=admin_headers)
        assert r.status_code == 200
        assert any(m["concept"] == "flete" for m in r.json())


class TestSalesReport:
    def test_rep02_sales_report_grouped(self, client, admin_headers, fresh_warehouse, fresh_product):
        _add_stock(client, admin_headers, fresh_product["id"], fresh_warehouse["id"], 20)
        _open_cash(client, admin_headers)
        _sell(client, admin_headers, fresh_warehouse["id"], fresh_product["id"], 2, "10.00")

        for group in ("dia", "usuario", "producto", "categoria"):
            r = client.get(
                "/api/v1/reports/sales",
                params={"group_by": group},
                headers=admin_headers,
            )
            assert r.status_code == 200, f"group_by={group} fallo: {r.text}"
            rows = r.json()
            assert len(rows) >= 1
            assert {"key", "label", "transactions_count", "quantity", "total"} <= set(rows[0].keys())

        # Filtro por producto
        r = client.get(
            "/api/v1/reports/sales",
            params={"group_by": "producto", "product_id": fresh_product["id"]},
            headers=admin_headers,
        )
        assert r.status_code == 200
        assert len(r.json()) == 1
        assert Decimal(r.json()[0]["quantity"]) >= Decimal("2")


class TestAudit:
    def test_aud01_action_logged(self, client, admin_headers):
        r = client.post(
            "/api/v1/products",
            json={
                "code": f"AUD-{uuid.uuid4().hex[:6]}",
                "name": "Producto auditado",
                "base_cost": "5.00",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201

        r = client.get("/api/v1/audit", params={"entity": "product"}, headers=admin_headers)
        assert r.status_code == 200
        entries = r.json()
        assert len(entries) >= 1
        assert entries[0]["action"] == "crear"
        assert entries[0]["user"]["username"] == "admin"

    def test_aud02_cashier_forbidden(self, client, admin_headers):
        r = client.post(
            "/api/v1/users",
            json={
                "username": f"cajero-{uuid.uuid4().hex[:6]}",
                "full_name": "Cajero Audit",
                "password": "Cajero123!",
                "role_name": "cajero",
            },
            headers=admin_headers,
        )
        cashier = r.json()
        r = client.post(
            "/api/v1/auth/login",
            data={"username": cashier["username"], "password": "Cajero123!"},
        )
        cashier_headers = {"Authorization": f"Bearer {r.json()['access_token']}"}
        r = client.get("/api/v1/audit", headers=cashier_headers)
        assert r.status_code == 403
