import { apiClient } from "./client";
import type { DashboardSummary } from "../types";

export async function getDashboard(): Promise<DashboardSummary> {
  const { data } = await apiClient.get("/reports/dashboard");
  return data as DashboardSummary;
}
