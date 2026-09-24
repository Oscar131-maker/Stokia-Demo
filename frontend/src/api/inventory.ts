import { apiClient } from "./client";
import type { Inventory } from "../types";

export async function getWarehouseInventory(warehouseId: string, lowStockOnly = false): Promise<Inventory[]> {
  const { data } = await apiClient.get(`/warehouses/${warehouseId}/inventory`, {
    params: lowStockOnly ? { low_stock_only: true } : {},
  });
  return data as Inventory[];
}
