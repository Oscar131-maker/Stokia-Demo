import { apiClient } from "./client";
import type { Customer, Product, Supplier, Warehouse } from "../types";

export async function searchProducts(q: string): Promise<Product[]> {
  const { data } = await apiClient.get("/products", { params: q ? { q } : {} });
  return data as Product[];
}

export async function listWarehouses(): Promise<Warehouse[]> {
  const { data } = await apiClient.get("/warehouses");
  return data as Warehouse[];
}

export async function listCustomers(q?: string): Promise<Customer[]> {
  const { data } = await apiClient.get("/customers", { params: q ? { q } : {} });
  return data as Customer[];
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

export async function createSupplier(payload: {
  business_name: string;
  tax_id: string;
  phone?: string;
  email?: string;
}): Promise<Supplier> {
  const { data } = await apiClient.post("/suppliers", payload);
  return data as Supplier;
}
