import { apiClient } from "./client";
import type { DashboardSummary, SalesReportRow } from "../types";

export async function getDashboard(): Promise<DashboardSummary> {
  const { data } = await apiClient.get("/reports/dashboard");
  return data as DashboardSummary;
}

export type SalesGroupBy = "dia" | "usuario" | "producto" | "categoria";

export interface SalesReportFilters {
  group_by?: SalesGroupBy;
  date_from?: string;
  date_to?: string;
  user_id?: string;
  product_id?: string;
  category?: string;
}

export async function getSalesReport(filters: SalesReportFilters): Promise<SalesReportRow[]> {
  const { data } = await apiClient.get("/reports/sales", { params: filters });
  return data as SalesReportRow[];
}
