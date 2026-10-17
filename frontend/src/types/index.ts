export type RoleName = "administrador" | "gerencia" | "cajero" | "bodega" | "compras";

export interface Role {
  id: string;
  name: RoleName;
  description: string | null;
}

export interface User {
  id: string;
  username: string;
  email: string | null;
  full_name: string;
  is_active: boolean;
  role: Role;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  category: string | null;
  brand: string | null;
  unit_of_measure: string;
  base_cost: string;
  active: boolean;
}

export interface Category {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
}

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  address: string | null;
  active: boolean;
}

export interface Inventory {
  id: string;
  product_id: string;
  warehouse_id: string;
  quantity: string;
  min_stock: string;
  is_low_stock: boolean;
}

export interface ProductInventoryItem {
  warehouse_id: string;
  warehouse_name: string;
  quantity: string;
}

export interface Customer {
  id: string;
  business_name: string;
  tax_id: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  customer_type: string;
  credit_terms_days: number;
  active: boolean;
}

export interface Supplier {
  id: string;
  business_name: string;
  tax_id: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  active: boolean;
}

export type CashRegisterStatus = "abierta" | "cerrada";

export interface CashRegister {
  id: string;
  status: CashRegisterStatus;
  opened_by_id: string;
  closed_by_id: string | null;
  opening_amount: string;
  expected_amount: string | null;
  counted_amount: string | null;
  difference: string | null;
  opened_at: string;
  closed_at: string | null;
  notes: string | null;
}

export type CashMovementType = "ingreso" | "egreso";

export interface CashMovement {
  id: string;
  cash_register_id: string;
  movement_type: CashMovementType;
  amount: string;
  concept: string;
  created_at: string;
}

export type SalesDocumentType = "venta" | "proforma" | "remision";
export type PaymentMethod = "efectivo" | "transferencia" | "tarjeta";

export interface TransactionItem {
  id: string;
  product_id: string;
  quantity: string;
  unit_cost: string;
  unit_price: string;
  discount: string;
  subtotal: string;
  product: Product | null;
}

export interface Payment {
  id: string;
  method: PaymentMethod;
  amount: string;
  reference: string | null;
}

export interface Transaction {
  id: string;
  transaction_type: "venta" | "compra";
  document_type: SalesDocumentType | null;
  status: "completada" | "anulada";
  document_number: string | null;
  customer_id: string | null;
  supplier_id: string | null;
  warehouse_id: string;
  cash_register_id: string | null;
  user_id: string;
  subtotal: string;
  discount: string;
  tax: string;
  total: string;
  notes: string | null;
  created_at: string;
  customer?: Customer | null;
  warehouse?: Warehouse | null;
  user?: User | null;
  items: TransactionItem[];
  payments: Payment[];
}

export interface TopProductItem {
  product_id: string;
  code: string;
  name: string;
  total_quantity: string;
  total_amount: string;
}

export interface LowStockItem {
  product_id: string;
  warehouse_id: string;
  product_code: string;
  product_name: string;
  warehouse_name: string;
  quantity: string;
  min_stock: string;
}

export interface DashboardSummary {
  ventas_hoy: string;
  ventas_mes: string;
  top_productos: TopProductItem[];
  inventario_valorizado: string;
  productos_bajo_stock: LowStockItem[];
}
