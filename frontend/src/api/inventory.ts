import { apiClient } from "./client";
import type { Inventory, ProductInventoryItem } from "../types";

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
