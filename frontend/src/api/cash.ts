import { apiClient } from "./client";
import type { CashMovement, CashRegister, CashRegisterHistory, CashRegisterStatus } from "../types";

export async function getCurrentRegister(): Promise<CashRegister | null> {
  const { data } = await apiClient.get("/cash-registers/current");
  return data;
}

export async function openRegister(openingAmount: number, notes?: string): Promise<CashRegister> {
  const { data } = await apiClient.post("/cash-registers/open", {
    opening_amount: openingAmount.toFixed(4),
    notes: notes || null,
  });
  return data;
}

export async function closeRegister(registerId: string, countedAmount: number, notes?: string): Promise<CashRegister> {
  const { data } = await apiClient.post(`/cash-registers/${registerId}/close`, {
    counted_amount: countedAmount.toFixed(4),
    notes: notes || null,
  });
  return data;
}

export async function createCashMovement(
  registerId: string,
  movementType: "ingreso" | "egreso",
  amount: number,
  concept: string,
) {
  const { data } = await apiClient.post(`/cash-registers/${registerId}/movements`, {
    movement_type: movementType,
    amount: amount.toFixed(4),
    concept,
  });
  return data;
}

export async function listRegisters(filters: {
  status?: CashRegisterStatus;
  date_from?: string;
  date_to?: string;
} = {}): Promise<CashRegisterHistory[]> {
  const { data } = await apiClient.get("/cash-registers/history", { params: filters });
  return data as CashRegisterHistory[];
}

export async function getRegisterMovements(registerId: string): Promise<CashMovement[]> {
  const { data } = await apiClient.get(`/cash-registers/${registerId}/movements`);
  return data as CashMovement[];
}
