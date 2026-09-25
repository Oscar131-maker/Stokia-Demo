from decimal import Decimal

import uuid


class TestSecurity:
    def test_sec01_login_valid(self, client):
        r = client.post("/api/v1/auth/login", data={"username": "admin", "password": "ChangeMe123!"})
        assert r.status_code == 200
        assert "access_token" in r.json()

    def test_sec02_rbac_cashier_cannot_create_product(self, client, admin_headers):
        # Crear usuario cajero
        r = client.post(
            "/api/v1/users",
            json={
                "username": f"cajero-{uuid.uuid4().hex[:6]}",
                "full_name": "Cajero Test",
                "password": "Cajero123!",
                "role_name": "cajero",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201
        cashier = r.json()

        # Login como cajero
        r = client.post("/api/v1/auth/login", data={"username": cashier["username"], "password": "Cajero123!"})
        assert r.status_code == 200
        token = r.json()["access_token"]
        cashier_headers = {"Authorization": f"Bearer {token}"}

        # Intentar crear producto con rol cajero
        r = client.post(
            "/api/v1/products",
            json={
                "code": f"PROD-{uuid.uuid4().hex[:6]}",
                "name": "Producto Cajero",
                "base_cost": "10.00",
            },
            headers=cashier_headers,
        )
        assert r.status_code == 403


class TestInventory:
    def test_inv01_create_product(self, client, admin_headers):
        r = client.post(
            "/api/v1/products",
            json={
                "code": f"PROD-{uuid.uuid4().hex[:6]}",
                "name": "Producto Inventario",
                "category": "Ferretería",
                "brand": "Genérico",
                "unit_of_measure": "UND",
                "base_cost": "15.00",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201
        assert r.json()["code"]

    def test_inv02_get_warehouse_inventory(self, client, admin_headers, fresh_warehouse):
        r = client.get(f"/api/v1/warehouses/{fresh_warehouse['id']}/inventory", headers=admin_headers)
        assert r.status_code == 200

    def test_inv03_adjust_stock(self, client, admin_headers, fresh_warehouse, fresh_product):
        r = client.post(
            "/api/v1/warehouses/inventory/adjustments",
            json={
                "product_id": fresh_product["id"],
                "warehouse_id": fresh_warehouse["id"],
                "quantity": "20",
                "positive": True,
                "notes": "Ajuste inicial",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201

        # Correlación: la existencia refleja el ajuste
        r = client.get(f"/api/v1/warehouses/{fresh_warehouse['id']}/inventory", headers=admin_headers)
        item = next((i for i in r.json() if i["product_id"] == fresh_product["id"]), None)
        assert item is not None
        assert Decimal(item["quantity"]) == Decimal("20")


class TestPricing:
    def test_prc01_create_price_list(self, client, admin_headers):
        r = client.post(
            "/api/v1/price-lists",
            json={"name": f"Lista-{uuid.uuid4().hex[:6]}", "description": "Lista de prueba"},
            headers=admin_headers,
        )
        assert r.status_code == 201
        assert "id" in r.json()

    def test_prc02_dynamic_price(self, client, admin_headers, fresh_product):
        # Crear lista de precios
        r = client.post(
            "/api/v1/price-lists",
            json={"name": f"Lista-{uuid.uuid4().hex[:6]}"},
            headers=admin_headers,
        )
        price_list = r.json()

        # Asociar producto con 25% de margen
        r = client.post(
            "/api/v1/products/prices",
            json={
                "product_id": fresh_product["id"],
                "price_list_id": price_list["id"],
                "profit_margin_percent": "25.00",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201
        data = r.json()

        # Correlación: el precio se calcula como costo * (1 + margen)
        assert Decimal(data["final_price"]) == Decimal("12.50")  # 10 * 1.25


class TestActors:
    def test_ent01_create_customer(self, client, admin_headers):
        r = client.post(
            "/api/v1/customers",
            json={
                "business_name": f"Cliente {uuid.uuid4().hex[:6]}",
                "tax_id": f"RUC{uuid.uuid4().hex[:10]}",
                "phone": "0999999999",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201
        assert r.json()["tax_id"]

    def test_ent01_create_supplier(self, client, admin_headers):
        r = client.post(
            "/api/v1/suppliers",
            json={
                "business_name": f"Proveedor {uuid.uuid4().hex[:6]}",
                "tax_id": f"RUC{uuid.uuid4().hex[:10]}",
                "phone": "0999999999",
            },
            headers=admin_headers,
        )
        assert r.status_code == 201
        assert r.json()["tax_id"]


class TestPurchases:
    def test_pur01_create_purchase_updates_inventory(self, client, admin_headers, fresh_warehouse, fresh_product):
        # Crear proveedor
        r = client.post(
            "/api/v1/suppliers",
            json={"business_name": "Proveedor", "tax_id": f"RUC{uuid.uuid4().hex[:10]}"},
            headers=admin_headers,
        )
        supplier = r.json()

        r = client.post(
            "/api/v1/purchases",
            json={
                "supplier_id": supplier["id"],
                "warehouse_id": fresh_warehouse["id"],
                "items": [
                    {"product_id": fresh_product["id"], "quantity": "10", "unit_cost": "12.00"}
                ],
            },
            headers=admin_headers,
        )
        assert r.status_code == 201
        purchase = r.json()
        assert purchase["transaction_type"] == "compra"

        # Correlación: el inventario aumenta y el costo base se recalcula
        r = client.get(f"/api/v1/warehouses/{fresh_warehouse['id']}/inventory", headers=admin_headers)
        item = next((i for i in r.json() if i["product_id"] == fresh_product["id"]), None)
        assert item is not None
        assert Decimal(item["quantity"]) == Decimal("10")

        r = client.get(f"/api/v1/products/{fresh_product['id']}", headers=admin_headers)
        assert Decimal(r.json()["base_cost"]) == Decimal("12.00")


class TestSales:
    def _open_cash_register(self, client, admin_headers):
        r = client.post("/api/v1/cash-registers/open", json={"opening_amount": "50.00"}, headers=admin_headers)
        assert r.status_code == 201
        return r.json()

    def test_sal02_create_sale(self, client, admin_headers, fresh_warehouse, fresh_product):
        # Abrir caja e ingresar stock
        self._open_cash_register(client, admin_headers)
        client.post(
            "/api/v1/warehouses/inventory/adjustments",
            json={
                "product_id": fresh_product["id"],
                "warehouse_id": fresh_warehouse["id"],
                "quantity": "100",
                "positive": True,
            },
            headers=admin_headers,
        )

        r = client.post(
            "/api/v1/sales",
            json={
                "document_type": "venta",
                "warehouse_id": fresh_warehouse["id"],
                "items": [
                    {"product_id": fresh_product["id"], "quantity": "5", "unit_price": "20.00"}
                ],
                "payments": [{"method": "efectivo", "amount": "100.00"}],
            },
            headers=admin_headers,
        )
        assert r.status_code == 201
        sale = r.json()
        assert sale["transaction_type"] == "venta"

        # Correlación: el stock disminuye
        r = client.get(f"/api/v1/warehouses/{fresh_warehouse['id']}/inventory", headers=admin_headers)
        item = next((i for i in r.json() if i["product_id"] == fresh_product["id"]), None)
        assert Decimal(item["quantity"]) == Decimal("95")

    def test_sal03_insufficient_stock(self, client, admin_headers, fresh_warehouse, fresh_product):
        self._open_cash_register(client, admin_headers)
        client.post(
            "/api/v1/warehouses/inventory/adjustments",
            json={
                "product_id": fresh_product["id"],
                "warehouse_id": fresh_warehouse["id"],
                "quantity": "3",
                "positive": True,
            },
            headers=admin_headers,
        )

        r = client.post(
            "/api/v1/sales",
            json={
                "document_type": "venta",
                "warehouse_id": fresh_warehouse["id"],
                "items": [
                    {"product_id": fresh_product["id"], "quantity": "10", "unit_price": "20.00"}
                ],
                "payments": [{"method": "efectivo", "amount": "200.00"}],
            },
            headers=admin_headers,
        )
        assert r.status_code == 400


class TestCash:
    def test_csh01_open_cash_register(self, client, admin_headers):
        r = client.post("/api/v1/cash-registers/open", json={"opening_amount": "100.00"}, headers=admin_headers)
        assert r.status_code == 201
        assert r.json()["status"] == "abierta"

    def test_csh04_close_cash_register(self, client, admin_headers):
        r = client.post("/api/v1/cash-registers/open", json={"opening_amount": "100.00"}, headers=admin_headers)
        register = r.json()

        r = client.post(
            f"/api/v1/cash-registers/{register['id']}/close",
            json={"counted_amount": "100.00"},
            headers=admin_headers,
        )
        assert r.status_code == 200
        assert r.json()["status"] == "cerrada"


class TestReports:
    def test_rep01_dashboard(self, client, admin_headers):
        r = client.get("/api/v1/reports/dashboard", headers=admin_headers)
        assert r.status_code == 200
        data = r.json()
        assert "ventas_hoy" in data
        assert "inventario_valorizado" in data
