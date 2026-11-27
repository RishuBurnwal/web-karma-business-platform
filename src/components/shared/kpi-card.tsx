import { Link } from "@tanstack/react-router";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { Icon } from "./icon";
import { accentTint, accentVar } from "@/lib/accents";
import type { AccentKey } from "@/lib/types";
import { cn } from "@/lib/utils";

export function TrendChip({
  delta,
  suffix = "vs last period",
}: {
  delta: number;
  suffix?: string;
}) {
  const up = delta >= 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
        up ? "bg-brand-green/10 text-brand-green" : "bg-brand-red/10 text-brand-red",
      )}
    >
      {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
      {up ? "+" : ""}
      {delta.toFixed(1)}%
      <span className="hidden font-normal text-muted-foreground sm:inline">{suffix}</span>
    </span>
  );
}

export function KpiCard({
  label,
  value,
  delta,
  accent,
  icon,
  series,
  href,
}: {
  label: string;
  value: string;
  delta?: number;
  accent: AccentKey;
  icon: string;
  series: { i: number; v: number }[];
  href?: string;
}) {
  const body = (
    <div className="card-surface group relative overflow-hidden pb-0 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-pop">
      <div className="p-4">
        <div className="flex items-start justify-between">
          <span className={cn("grid size-9 place-items-center rounded-xl", accentTint[accent])}>
            <Icon name={icon} className="size-[18px]" />
          </span>
          {delta !== undefined && <TrendChip delta={delta} />}
        </div>
        <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums">{value}</p>
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
      </div>
      <div className="h-10 w-full opacity-90">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={series} margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient
                id={`spark-${accent}-${label.replace(/\W/g, "")}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={accentVar[accent]} stopOpacity={0.35} />
                <stop offset="100%" stopColor={accentVar[accent]} stopOpacity={0} />
              </linearGradient>
            </defs>
            <Area
              type="monotone"
              dataKey="v"
              stroke={accentVar[accent]}
              strokeWidth={2}
              fill={`url(#spark-${accent}-${label.replace(/\W/g, "")})`}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );

  return href ? (
    <Link to={href} className="block">
      {body}
    </Link>
  ) : (
    body
  );
}
