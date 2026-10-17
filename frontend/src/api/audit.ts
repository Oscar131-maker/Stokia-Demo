import { apiClient } from "./client";
import type { AuditLogEntry } from "../types";

export interface AuditFilters {
  user_id?: string;
  entity?: string;
  action?: string;
  date_from?: string;
  date_to?: string;
}

export async function listAuditLog(filters: AuditFilters = {}): Promise<AuditLogEntry[]> {
  const { data } = await apiClient.get("/audit", { params: filters });
  return data as AuditLogEntry[];
}
