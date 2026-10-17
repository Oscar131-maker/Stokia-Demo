import { apiClient } from "./client";
import type { CartLine } from "../store/cart";
import type { SalesDocumentType, Transaction } from "../types";

export interface SalesHistoryFilters {
  customerId?: string;
  documentType?: SalesDocumentType;
  status?: "completada" | "anulada";
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string; // YYYY-MM-DD (inclusive)
  q?: string;
  limit?: number;
  offset?: number;
}

export async function listSales(filters: SalesHistoryFilters = {}): Promise<Transaction[]> {
  const params: Record<string, string | number> = {};
  if (filters.customerId) params.customer_id = filters.customerId;
  if (filters.documentType) params.document_type = filters.documentType;
  if (filters.status) params.status = filters.status;
  if (filters.dateFrom) params.date_from = filters.dateFrom;
  if (filters.dateTo) params.date_to = filters.dateTo;
  if (filters.q) params.q = filters.q;
  if (filters.limit) params.limit = filters.limit;
  if (filters.offset) params.offset = filters.offset;
  const { data } = await apiClient.get("/sales", { params });
  return data as Transaction[];
}

export interface PaymentInput {
  method: "efectivo" | "transferencia" | "tarjeta";
  amount: number;
  reference?: string;
}

export async function registerSale(params: {
  documentType: SalesDocumentType;
  warehouseId: string;
  customerId: string | null;
  lines: CartLine[];
  payments: PaymentInput[];
}): Promise<Transaction> {
  const { data } = await apiClient.post("/sales", {
    document_type: params.documentType,
    warehouse_id: params.warehouseId,
    customer_id: params.customerId,
    items: params.lines.map((l) => ({
      product_id: l.product.id,
      quantity: l.quantity.toString(),
      unit_price: l.unitPrice.toFixed(4),
      discount: l.discount.toFixed(4),
    })),
    payments: params.payments.map((p) => ({
      method: p.method,
      amount: p.amount.toFixed(4),
      reference: p.reference || null,
    })),
  });
  return data as Transaction;
}

export async function voidSale(transactionId: string, reason?: string): Promise<Transaction> {
  const { data } = await apiClient.post(`/sales/${transactionId}/void`, null, {
    params: reason ? { reason } : {},
  });
  return data as Transaction;
}
