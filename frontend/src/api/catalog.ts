import { apiClient } from "./client";
import type {
  Category,
  Customer,
  CustomerSpecialPrice,
  PriceHistoryEntry,
  PriceList,
  Product,
  ProductPrice,
  Supplier,
  SupplierCostRow,
  SupplierProductCost,
  Transaction,
  User,
  Warehouse,
} from "../types";

export async function searchProducts(q: string): Promise<Product[]> {
  const { data } = await apiClient.get("/products", { params: q ? { q } : {} });
  return data as Product[];
}

export async function listCategories(): Promise<Category[]> {
  const { data } = await apiClient.get("/categories");
  return data as Category[];
}

export async function createCategory(payload: { name: string; description?: string }): Promise<Category> {
  const { data } = await apiClient.post("/categories", payload);
  return data as Category;
}

export async function updateCategory(
  id: string,
  payload: { name?: string; description?: string; active?: boolean }
): Promise<Category> {
  const { data } = await apiClient.patch(`/categories/${id}`, payload);
  return data as Category;
}

export async function deleteCategory(id: string): Promise<void> {
  await apiClient.delete(`/categories/${id}`);
}

export async function listWarehouses(): Promise<Warehouse[]> {
  const { data } = await apiClient.get("/warehouses");
  return data as Warehouse[];
}

export async function createWarehouse(payload: { code: string; name: string; address?: string }): Promise<Warehouse> {
  const { data } = await apiClient.post("/warehouses", payload);
  return data as Warehouse;
}

export async function updateWarehouse(
  id: string,
  payload: { code?: string; name?: string; address?: string }
): Promise<Warehouse> {
  const { data } = await apiClient.patch(`/warehouses/${id}`, payload);
  return data as Warehouse;
}

export async function deactivateWarehouse(id: string): Promise<void> {
  await apiClient.delete(`/warehouses/${id}`);
}

export async function listCustomers(q?: string): Promise<Customer[]> {
  const { data } = await apiClient.get("/customers", { params: q ? { q } : {} });
  return data as Customer[];
}

export async function getCustomerSales(customerId: string): Promise<Transaction[]> {
  const { data } = await apiClient.get(`/customers/${customerId}/sales`);
  return data as Transaction[];
}

export async function listSuppliers(q?: string): Promise<Supplier[]> {
  const { data } = await apiClient.get("/suppliers", { params: q ? { q } : {} });
  return data as Supplier[];
}

export async function createCustomer(payload: {
  business_name: string;
  tax_id: string;
  phone?: string;
  email?: string;
}): Promise<Customer> {
  const { data } = await apiClient.post("/customers", payload);
  return data as Customer;
}

export async function updateCustomer(
  id: string,
  payload: Partial<Omit<Customer, "id" | "active">>
): Promise<Customer> {
  const { data } = await apiClient.patch(`/customers/${id}`, payload);
  return data as Customer;
}

export async function deactivateCustomer(id: string): Promise<void> {
  await apiClient.delete(`/customers/${id}`);
}

export async function createSupplier(payload: {
  business_name: string;
  tax_id: string;
  phone?: string;
  email?: string;
}): Promise<Supplier> {
  const { data } = await apiClient.post("/suppliers", payload);
  return data as Supplier;
}

export async function updateSupplier(
  id: string,
  payload: Partial<Omit<Supplier, "id" | "active">>
): Promise<Supplier> {
  const { data } = await apiClient.patch(`/suppliers/${id}`, payload);
  return data as Supplier;
}

export async function deactivateSupplier(id: string): Promise<void> {
  await apiClient.delete(`/suppliers/${id}`);
}

export async function createProduct(payload: {
  code: string;
  name: string;
  category?: string;
  brand?: string;
  unit_of_measure?: string;
  base_cost?: string;
}): Promise<Product> {
  const { data } = await apiClient.post("/products", payload);
  return data as Product;
}

export async function updateProduct(
  productId: string,
  payload: {
    name?: string;
    category?: string;
    brand?: string;
    unit_of_measure?: string;
    active?: boolean;
  }
): Promise<Product> {
  const { data } = await apiClient.patch(`/products/${productId}`, payload);
  return data as Product;
}

export async function deactivateProduct(productId: string): Promise<Product> {
  const { data } = await apiClient.patch(`/products/${productId}`, { active: false });
  return data as Product;
}

export async function listPriceLists(): Promise<PriceList[]> {
  const { data } = await apiClient.get("/price-lists");
  return data as PriceList[];
}

export async function listUsers(): Promise<User[]> {
  const { data } = await apiClient.get("/users");
  return data as User[];
}

export async function getProductPrices(productId: string): Promise<ProductPrice[]> {
  const { data } = await apiClient.get(`/products/${productId}/prices`);
  return data as ProductPrice[];
}

export async function assignProductPrice(payload: {
  product_id: string;
  price_list_id: string;
  profit_margin_percent: string;
  fixed_price?: string | null;
}): Promise<ProductPrice> {
  const { data } = await apiClient.post("/products/prices", payload);
  return data as ProductPrice;
}

export async function updateProductPrice(
  productPriceId: string,
  payload: { profit_margin_percent?: string; fixed_price?: string | null; reason?: string }
): Promise<ProductPrice> {
  const { data } = await apiClient.patch(`/products/prices/${productPriceId}`, payload);
  return data as ProductPrice;
}

export async function getPriceHistory(productId: string): Promise<PriceHistoryEntry[]> {
  const { data } = await apiClient.get(`/products/${productId}/price-history`);
  return data as PriceHistoryEntry[];
}

export async function getSpecialPrices(productId: string): Promise<CustomerSpecialPrice[]> {
  const { data } = await apiClient.get(`/products/${productId}/special-prices`);
  return data as CustomerSpecialPrice[];
}

export async function upsertSpecialPrice(payload: {
  product_id: string;
  customer_id: string;
  fixed_price: string;
  valid_until?: string | null;
}): Promise<CustomerSpecialPrice> {
  const { data } = await apiClient.post("/products/special-prices", payload);
  return data as CustomerSpecialPrice;
}

export async function deleteSpecialPrice(id: string): Promise<void> {
  await apiClient.delete(`/products/special-prices/${id}`);
}

export async function getSupplierPurchases(
  supplierId: string,
  filters: { date_from?: string; date_to?: string } = {}
): Promise<Transaction[]> {
  const { data } = await apiClient.get(`/suppliers/${supplierId}/purchases`, { params: filters });
  return data as Transaction[];
}

export async function getSupplierCosts(supplierId: string): Promise<SupplierProductCost[]> {
  const { data } = await apiClient.get(`/suppliers/${supplierId}/costs`);
  return data as SupplierProductCost[];
}

export async function getCostComparison(productId: string): Promise<SupplierCostRow[]> {
  const { data } = await apiClient.get(`/suppliers/cost-comparison/${productId}`);
  return data as SupplierCostRow[];
}

export interface PurchasesFilters {
  supplier_id?: string;
  warehouse_id?: string;
  date_from?: string;
  date_to?: string;
}

export async function listPurchases(filters: PurchasesFilters = {}): Promise<Transaction[]> {
  const { data } = await apiClient.get("/purchases", {
    params: {
      ...(filters.supplier_id ? { supplier_id: filters.supplier_id } : {}),
      ...(filters.warehouse_id ? { warehouse_id: filters.warehouse_id } : {}),
      ...(filters.date_from ? { date_from: filters.date_from } : {}),
      ...(filters.date_to ? { date_to: filters.date_to } : {}),
    },
  });
  return data as Transaction[];
}

export async function registerPurchase(payload: {
  supplier_id: string;
  warehouse_id: string;
  items: { product_id: string; quantity: string; unit_cost: string }[];
  notes?: string;
}): Promise<Transaction> {
  const { data } = await apiClient.post("/purchases", payload);
  return data as Transaction;
}
