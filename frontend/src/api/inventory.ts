import { apiClient } from "./client";
import type { Inventory, KardexEntry, MovementType, ProductInventoryItem } from "../types";

export async function getWarehouseInventory(warehouseId: string, lowStockOnly = false): Promise<Inventory[]> {
  const { data } = await apiClient.get(`/warehouses/${warehouseId}/inventory`, {
    params: lowStockOnly ? { low_stock_only: true } : {},
  });
  return data as Inventory[];
}

export async function adjustStock(payload: {
  product_id: string;
  warehouse_id: string;
  quantity: string;
  positive: boolean;
  notes?: string;
}): Promise<void> {
  await apiClient.post("/warehouses/inventory/adjustments", payload);
}

export async function setMinStock(warehouseId: string, productId: string, min_stock: string): Promise<Inventory> {
  const { data } = await apiClient.patch(`/warehouses/${warehouseId}/inventory/${productId}/min-stock`, {
    min_stock,
  });
  return data as Inventory;
}

export async function getProductInventory(productId: string): Promise<ProductInventoryItem[]> {
  const { data } = await apiClient.get(`/products/${productId}/inventory`);
  return data as ProductInventoryItem[];
}

export interface KardexFilters {
  warehouse_id?: string;
  movement_type?: MovementType;
  date_from?: string;
  date_to?: string;
}

export async function getProductKardex(productId: string, filters: KardexFilters = {}): Promise<KardexEntry[]> {
  const { data } = await apiClient.get(`/products/${productId}/kardex`, {
    params: {
      ...(filters.warehouse_id ? { warehouse_id: filters.warehouse_id } : {}),
      ...(filters.movement_type ? { movement_type: filters.movement_type } : {}),
      ...(filters.date_from ? { date_from: filters.date_from } : {}),
      ...(filters.date_to ? { date_to: filters.date_to } : {}),
    },
  });
  return data as KardexEntry[];
}
