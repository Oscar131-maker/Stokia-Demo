from fastapi import APIRouter

from app.api.v1 import (
    audit,
    auth,
    cash_registers,
    categories,
    customers,
    price_lists,
    products,
    purchases,
    reports,
    sales,
    suppliers,
    users,
    warehouses,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(categories.router)
api_router.include_router(products.router)
api_router.include_router(price_lists.router)
api_router.include_router(warehouses.router)
api_router.include_router(customers.router)
api_router.include_router(suppliers.router)
api_router.include_router(cash_registers.router)
api_router.include_router(sales.router)
api_router.include_router(purchases.router)
api_router.include_router(reports.router)
api_router.include_router(audit.router)
