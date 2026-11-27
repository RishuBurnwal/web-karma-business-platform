import { useAuth } from "@/lib/auth-context";
import { useQueryClient } from "@tanstack/react-query";
import { useRouterState, useNavigate } from "@tanstack/react-router";
import { Bell, Calendar, ChevronDown, Menu, RefreshCw } from "lucide-react";
import { useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PAGE_META } from "@/lib/nav";
import { ROLE_LABEL, useAppState } from "@/lib/app-state";
import { formatDateRange } from "@/lib/format";
import { cn } from "@/lib/utils";
import { moduleDateColumns } from "@/lib/module-filters";

const RANGES = [
  { days: 0, label: "All time" },
  { days: 7, label: "Last 7 days" },
  { days: 14, label: "Last 14 days" },
  { days: 30, label: "Last 30 days" },
  { days: 60, label: "Last 60 days" },
  { days: 90, label: "Last 90 days" },
];

function pageMeta(pathname: string) {
  if (PAGE_META[pathname]) return PAGE_META[pathname]!;
  const match = Object.keys(PAGE_META)
    .filter((k) => k !== "/" && pathname.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  return match ? PAGE_META[match]! : { title: "Web Karma", description: "Scraping platform" };
}

export function TopBar() {
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const meta = pageMeta(pathname);
  const navigate = useNavigate();
  const dateColumn = moduleDateColumns[pathname.slice(1).replaceAll("/", "-")];
  const { range, setRangeDays, role, setMobileNavOpen, toggleSidebar, pendingCounts } =
    useAppState();
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card/85 backdrop-blur-md">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-6">
        <button
          onClick={() => {
            setMobileNavOpen(true);
            toggleSidebar();
          }}
          className="rounded-lg border border-border p-2 text-muted-foreground transition-colors hover:bg-muted"
          aria-label="Toggle navigation"
        >
          <Menu className="size-4" />
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-bold tracking-tight md:text-lg">{meta.title}</h1>
          <p className="truncate text-xs text-muted-foreground">{meta.description}</p>
        </div>

        <div className="flex items-center gap-2">
          {dateColumn && (
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Filter date range"
                className="hidden items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:flex"
              >
                <Calendar className="size-3.5 text-brand-blue" />
                {range.days ? formatDateRange(range.from, range.to) : "All time"}
                <ChevronDown className="size-3.5 text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>
                  {dateColumn === "Date"
                    ? "Discovery date"
                    : dateColumn === "Detected"
                      ? "Detected date"
                      : "Created date"}
                </DropdownMenuLabel>
                {RANGES.map((r) => (
                  <DropdownMenuItem key={r.days} onClick={() => setRangeDays(r.days)}>
                    {r.label}
                    {range.days === r.days && (
                      <span className="ml-auto text-brand-blue">Active</span>
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <button
            aria-label="Refresh data"
            disabled={refreshing}
            onClick={refresh}
            className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium transition-colors hover:bg-muted"
          >
            <RefreshCw className={cn("size-3.5 text-brand-blue", refreshing && "animate-spin")} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Notifications"
              className="relative rounded-lg border border-border p-2 transition-colors hover:bg-muted"
            >
              <Bell className="size-4 text-muted-foreground" />
              <span className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-brand-red text-[9px] font-bold text-primary-foreground">
                {pendingCounts.mergeQueue ?? "—"}
              </span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuLabel>Notifications</DropdownMenuLabel>
              <DropdownMenuItem
                onClick={() => void navigate({ to: "/merge-history" })}
                className="flex-col items-start gap-0.5"
              >
                <span className="text-xs font-semibold">
                  {pendingCounts.mergeQueue == null
                    ? "Merge count unavailable"
                    : `${pendingCounts.mergeQueue} merges awaiting review`}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Data Quality · Merge queue
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => void navigate({ to: "/data-issues" })}
                className="flex-col items-start gap-0.5"
              >
                <span className="text-xs font-semibold">
                  {pendingCounts.issues == null
                    ? "Data issue count unavailable"
                    : `${pendingCounts.issues} open data issues`}
                </span>
                <span className="text-[11px] text-muted-foreground">Data Quality · Issues</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-2 rounded-full border border-border py-1 pl-1 pr-2.5 transition-colors hover:bg-muted">
              <span className="gradient-brand grid size-7 place-items-center rounded-full text-[11px] font-bold text-primary-foreground">
                WK
              </span>
              <span className="hidden text-left leading-tight md:block">
                <span className="block text-xs font-semibold">Web Karma Admin</span>
                <span className="block text-[10px] text-muted-foreground">{ROLE_LABEL[role]}</span>
              </span>
              <ChevronDown className="size-3.5 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>{user.username}</DropdownMenuLabel>
              <DropdownMenuItem disabled>{ROLE_LABEL[role]}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => void logout()}>Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
