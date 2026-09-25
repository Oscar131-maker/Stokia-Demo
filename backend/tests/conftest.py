import os

os.environ["DATABASE_URL"] = "postgresql://kepler_user:kepler_password@localhost:55432/kepler_ferreteria"
os.environ["ENVIRONMENT"] = "test"

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def admin_token(client):
    r = client.post("/api/v1/auth/login", data={"username": "admin", "password": "ChangeMe123!"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="session")
def admin_headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


@pytest.fixture(autouse=True)
def close_open_cash_register(client, admin_headers):
    r = client.get("/api/v1/cash-registers/current", headers=admin_headers)
    if r.status_code == 200 and r.json():
        reg = r.json()
        client.post(
            f"/api/v1/cash-registers/{reg['id']}/close",
            json={"counted_amount": str(reg["opening_amount"])},
            headers=admin_headers,
        )


@pytest.fixture
def fresh_product(client, admin_headers):
    payload = {
        "code": f"TEST-{__import__('uuid').uuid4().hex[:8]}",
        "name": "Producto de prueba",
        "category": "Ferretería",
        "brand": "Genérico",
        "unit_of_measure": "UND",
        "base_cost": "10.00",
    }
    r = client.post("/api/v1/products", json=payload, headers=admin_headers)
    assert r.status_code == 201
    return r.json()


@pytest.fixture
def fresh_warehouse(client, admin_headers):
    import uuid
    code = f"BOD-{uuid.uuid4().hex[:6]}"
    r = client.post("/api/v1/warehouses", json={"code": code, "name": f"Bodega {code}"}, headers=admin_headers)
    assert r.status_code == 201
    return r.json()
