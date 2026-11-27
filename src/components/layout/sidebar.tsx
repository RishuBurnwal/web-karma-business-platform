import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Icon } from "@/components/shared/icon";
import { NAV } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { useAppState } from "@/lib/app-state";

const BADGE_TINT = {
  violet: "bg-brand-violet/25 text-sidebar-accent-foreground",
  orange: "bg-brand-orange/30 text-sidebar-accent-foreground",
  red: "bg-brand-red/30 text-sidebar-accent-foreground",
} as const;

function NavList({ collapsed }: { collapsed: boolean }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { pendingCounts, role, setMobileNavOpen } = useAppState();

  return (
    <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4">
      {NAV.map((group, gi) => (
        <div key={group.label ?? `g${gi}`} className="mb-5">
          {group.label && !collapsed && (
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-sidebar-foreground/45">
              {group.label}
            </p>
          )}
          {group.label && collapsed && <div className="mx-auto mb-2 h-px w-6 bg-sidebar-border" />}
          <ul className="space-y-1">
            {group.items.map((item) => {
              const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
              const restricted = item.adminOnly && role !== "admin";
              const count = item.badge ? pendingCounts[item.badge] : null;
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    onClick={() => setMobileNavOpen(false)}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-200",
                      collapsed && "justify-center px-0",
                      active
                        ? "gradient-brand text-primary-foreground shadow-glow"
                        : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                      restricted && "opacity-45",
                    )}
                  >
                    <Icon name={item.icon} className="size-4 shrink-0" />
                    {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                    {!collapsed && count != null && (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums",
                          active
                            ? "bg-primary-foreground/20 text-primary-foreground"
                            : BADGE_TINT[item.badgeAccent ?? "violet"],
                        )}
                      >
                        {count}
                      </span>
                    )}
                    {collapsed && count != null && (
                      <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-brand-orange" />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function LogoBlock({ collapsed }: { collapsed: boolean }) {
  return (
    <div className={cn("flex items-center gap-3 px-5 py-5", collapsed && "justify-center px-0")}>
      <div className="gradient-brand grid size-9 shrink-0 place-items-center rounded-xl shadow-glow">
        <span className="text-sm font-black text-primary-foreground">W</span>
      </div>
      {!collapsed && (
        <div className="leading-tight">
          <p className="text-[15px] font-bold text-sidebar-accent-foreground">Web Karma</p>
          <p className="text-[11px] text-sidebar-foreground/50">Scraping Platform</p>
        </div>
      )}
    </div>
  );
}

export function Sidebar() {
  const { sidebarCollapsed, toggleSidebar, mobileNavOpen, setMobileNavOpen } = useAppState();

  return (
    <>
      {/* Desktop rail */}
      <aside
        className={cn(
          "gradient-sidebar fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-sidebar-border lg:flex",
          "transition-[width] duration-300 ease-out",
          sidebarCollapsed ? "w-[76px]" : "w-[268px]",
        )}
      >
        <LogoBlock collapsed={sidebarCollapsed} />
        <NavList collapsed={sidebarCollapsed} />
        <button
          onClick={toggleSidebar}
          className="m-3 flex items-center justify-center gap-2 rounded-lg border border-sidebar-border/70 py-2 text-xs font-medium text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        >
          {sidebarCollapsed ? (
            <ChevronRight className="size-4" />
          ) : (
            <>
              <ChevronLeft className="size-4" /> Collapse
            </>
          )}
        </button>
      </aside>

      {/* Mobile drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-foreground/40 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="gradient-sidebar absolute inset-y-0 left-0 flex w-[280px] flex-col animate-in slide-in-from-left duration-200">
            <div className="flex items-center justify-between pr-3">
              <LogoBlock collapsed={false} />
              <button
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg p-2 text-sidebar-foreground/70 hover:bg-sidebar-accent"
                aria-label="Close navigation"
              >
                <X className="size-4" />
              </button>
            </div>
            <NavList collapsed={false} />
          </aside>
        </div>
      )}
    </>
  );
}
