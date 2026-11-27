import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import type { Role } from "./types";

export type Permission =
  | "edit.target"
  | "review.match"
  | "merge.business"
  | "manage.taxonomy"
  | "manage.users"
  | "view.activity"
  | "edit.settings";
type AppState = {
  role: Role;
  can: (permission: Permission) => boolean;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  range: { from: Date; to: Date; days: number };
  setRangeDays: (days: number) => void;
  pendingCounts: { duplicates: number | null; mergeQueue: number | null; issues: number | null };
};
const Context = createContext<AppState | null>(null);
const permissions: Record<Role, Permission[]> = {
  viewer: [],
  operator: ["edit.target", "review.match", "merge.business", "manage.taxonomy"],
  admin: [
    "edit.target",
    "review.match",
    "merge.business",
    "manage.taxonomy",
    "manage.users",
    "view.activity",
    "edit.settings",
  ],
};
export function AppStateProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const quality = useQuery({
    queryKey: ["quality-summary"],
    queryFn: async () => {
      const response = await fetch("/api/data-quality/summary");
      if (!response.ok) throw new Error("Unable to read data quality counts.");
      return response.json() as Promise<{ duplicates: number; mergeQueue: number; issues: number }>;
    },
  });
  const role = user.role;
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [rangeDays, setRangeDays] = useState(0);
  const range = useMemo(() => {
    const to = new Date();
    const from = new Date(to.getTime() - (rangeDays - 1) * 86_400_000);
    return { from, to, days: rangeDays };
  }, [rangeDays]);
  const value = {
    role,
    can: useCallback((permission: Permission) => permissions[role].includes(permission), [role]),
    sidebarCollapsed,
    toggleSidebar: () => setSidebarCollapsed((value) => !value),
    mobileNavOpen,
    setMobileNavOpen,
    range,
    setRangeDays,
    pendingCounts: (!quality.isError && quality.data) || {
      duplicates: null,
      mergeQueue: null,
      issues: null,
    },
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useAppState() {
  const value = useContext(Context);
  if (!value) throw new Error("useAppState must be used inside AppStateProvider");
  return value;
}
export const ROLE_LABEL: Record<Role, string> = {
  viewer: "Viewer",
  operator: "Operator",
  admin: "Admin",
};
