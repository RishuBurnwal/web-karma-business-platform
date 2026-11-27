import { useQuery } from "@tanstack/react-query";
import type { Business, Category, DashboardData } from "./types";

async function request<T>(path: string): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store",
    headers: { accept: "application/json" },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? "Unable to load live database data.");
  }
  return response.json() as Promise<T>;
}

async function update<T>(path: string, payload: unknown): Promise<T> {
  const response = await fetch(path, {
    method: "PUT",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error("Unable to save live database settings.");
  return response.json() as Promise<T>;
}

export const useDashboard = () =>
  useQuery({ queryKey: ["dashboard"], queryFn: () => request<DashboardData>("/api/dashboard") });
export const useCategories = () =>
  useQuery({ queryKey: ["categories"], queryFn: () => request<Category[]>("/api/categories") });
export const useBusinesses = (
  filters: { search?: string; status?: string; localityId?: string; categoryId?: string } = {},
) =>
  useQuery({
    queryKey: ["businesses", filters],
    queryFn: () =>
      request<{ rows: Business[]; total: number }>(
        `/api/businesses?${new URLSearchParams({ q: filters.search ?? "", status: filters.status ?? "", localityId: filters.localityId ?? "", categoryId: filters.categoryId ?? "" })}`,
      ),
  });
export const useBusiness = (id: string) =>
  useQuery({
    queryKey: ["business", id],
    queryFn: () => request<Business>(`/api/businesses/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
  });
export const getSettings = () => request<Record<string, string>>("/api/settings");
export const saveSettings = (settings: Record<string, string>) =>
  update<Record<string, string>>("/api/settings", settings);
