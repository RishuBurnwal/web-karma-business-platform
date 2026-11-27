import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function SectionCard({
  title,
  subtitle,
  action,
  actionTo,
  actionLabel,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  actionTo?: string;
  actionLabel?: string;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("card-surface flex flex-col", className)}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 md:px-5">
        <div>
          <h2 className="text-sm font-bold tracking-tight">{title}</h2>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {action}
          {actionTo && (
            <Link
              to={actionTo}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue transition-opacity hover:opacity-75"
            >
              {actionLabel ?? "View all"} <ArrowRight className="size-3.5" />
            </Link>
          )}
        </div>
      </header>
      <div className={cn("flex-1 p-4 md:p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function MiniStat({
  label,
  value,
  delta,
  accent = "bg-brand-blue",
  to,
}: {
  label: string;
  value: number | string;
  delta?: number;
  accent?: string;
  to?: string;
}) {
  const content = (
    <div className="rounded-xl border border-border p-3 transition-colors hover:bg-accent/50">
      <div className="flex items-center gap-2">
        <span className={cn("size-2 rounded-full", accent)} />
        <span className="truncate text-[11px] font-medium text-muted-foreground">{label}</span>
      </div>
      <p className="mt-1.5 text-lg font-bold tabular-nums">{value}</p>
      {delta != null && (
        <p
          className={cn(
            "text-[10px] font-semibold",
            delta >= 0 ? "text-brand-green" : "text-brand-red",
          )}
        >
          {delta >= 0 ? "+" : ""}
          {delta}% <span className="font-normal text-muted-foreground">vs last 7 days</span>
        </p>
      )}
    </div>
  );
  return to ? (
    <Link to={to} className="block">
      {content}
    </Link>
  ) : (
    content
  );
}
