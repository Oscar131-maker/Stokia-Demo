import { apiClient } from "./client";
import type { Category, Customer, Product, Supplier, Transaction, Warehouse } from "../types";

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
