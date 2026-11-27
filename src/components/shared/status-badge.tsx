import { cn } from "@/lib/utils";

const MAP: Record<string, string> = {
  completed: "bg-brand-green/10 text-brand-green",
  active: "bg-brand-green/10 text-brand-green",
  matched: "bg-brand-green/10 text-brand-green",
  parsed: "bg-brand-green/10 text-brand-green",
  running: "bg-brand-blue/10 text-brand-blue",
  review: "bg-brand-orange/15 text-brand-orange",
  overdue: "bg-brand-orange/15 text-brand-orange",
  partial: "bg-brand-orange/15 text-brand-orange",
  unverified: "bg-brand-orange/15 text-brand-orange",
  failed: "bg-brand-red/10 text-brand-red",
  disabled: "bg-brand-red/10 text-brand-red",
  closed: "bg-brand-red/10 text-brand-red",
  unmatched: "bg-brand-red/10 text-brand-red",
  pending: "bg-muted text-muted-foreground",
  merged: "bg-muted text-muted-foreground",
  low: "bg-muted text-muted-foreground",
  normal: "bg-brand-blue/10 text-brand-blue",
  high: "bg-brand-orange/15 text-brand-orange",
  critical: "bg-brand-red/10 text-brand-red",
  medium: "bg-brand-orange/15 text-brand-orange",
  viewer: "bg-muted text-muted-foreground",
  operator: "bg-brand-blue/10 text-brand-blue",
  admin: "bg-brand-violet/10 text-brand-violet",
  rejected: "bg-brand-red/10 text-brand-red",
};

export function StatusBadge({
  status,
  label,
  className,
  progress,
}: {
  status: string;
  label?: string;
  className?: string;
  progress?: number | undefined;
}) {
  const tone = MAP[status] ?? "bg-muted text-muted-foreground";
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize",
          tone,
          className,
        )}
      >
        {status === "running" && (
          <span className="size-1.5 animate-pulse rounded-full bg-brand-blue" />
        )}
        {label ?? status}
      </span>
      {status === "running" && progress != null && (
        <span className="inline-flex min-w-[74px] items-center gap-1.5">
          <span className="h-1.5 w-12 overflow-hidden rounded-full bg-muted">
            <span
              className="gradient-brand block h-full rounded-full transition-all"
              style={{ width: `${progress}%` }}
            />
          </span>
          <span className="text-[10px] font-semibold tabular-nums text-muted-foreground">
            {progress}%
          </span>
        </span>
      )}
    </span>
  );
}

export function FreshnessDot({ days, threshold = 14 }: { days: number; threshold?: number }) {
  const tone =
    days === Infinity
      ? "bg-brand-red"
      : days <= threshold
        ? "bg-brand-green"
        : days <= threshold * 2
          ? "bg-brand-orange"
          : "bg-brand-red";
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", tone)} />;
}
