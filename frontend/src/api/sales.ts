import { apiClient } from "./client";
import type { CartLine } from "../store/cart";
import type { SalesDocumentType, Transaction } from "../types";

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
