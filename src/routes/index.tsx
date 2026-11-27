import { createFileRoute, Link } from "@tanstack/react-router";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { KpiCard } from "@/components/shared/kpi-card";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useDashboard } from "@/lib/api";
import { accentDot, accentVar } from "@/lib/accents";
import { formatDateTime, formatNumber, relativeTime } from "@/lib/format";

export const Route = createFileRoute("/")({ component: DashboardPage });
function DashboardPage() {
  const { data, isPending, error } = useDashboard();
  if (isPending)
    return <p className="p-5 text-sm text-muted-foreground">Loading live database data…</p>;
  if (error || !data)
    return (
      <div role="alert" className="space-y-3 p-5 text-sm text-destructive">
        <p>{error?.message ?? "Unable to load the live database."}</p>
        <Link to="/admin/database-health" className="underline">
          Open SQL Health
        </Link>
      </div>
    );
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.kpis.map((item) => (
          <KpiCard
            key={item.key}
            label={item.label}
            value={item.display}
            accent={item.accent}
            icon={item.icon}
            href={item.href}
            series={[]}
          />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <SectionCard title="Businesses by Category" subtitle="Live database aggregation">
          <div className="grid items-center gap-4 sm:grid-cols-[190px_1fr]">
            <div className="h-[190px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.categories}
                    dataKey="count"
                    nameKey="name"
                    innerRadius={58}
                    outerRadius={88}
                    paddingAngle={2}
                    stroke="none"
                  >
                    {data.categories.map((item) => (
                      <Cell key={item.id} fill={accentVar[item.accent]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="space-y-2">
              {data.categories.map((item) => (
                <li key={item.id} className="flex gap-2 text-xs">
                  <span className={`mt-1 size-2 rounded-full ${accentDot[item.accent]}`} />
                  <span className="flex-1">{item.name}</span>
                  <strong>{formatNumber(item.count)}</strong>
                </li>
              ))}
            </ul>
          </div>
        </SectionCard>
        <SectionCard title="Businesses by Country" subtitle="Live database aggregation">
          <ul className="space-y-3">
            {data.countries.map((item) => (
              <li key={item.code} className="flex items-center gap-3 text-sm">
                <span className="font-mono text-muted-foreground">{item.code}</span>
                <span className="flex-1">{item.name}</span>
                <strong>{formatNumber(item.count)}</strong>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <SectionCard title="Recent Imports" subtitle="Scrape and import runs stored in MySQL">
          <ul className="divide-y divide-border">
            {data.recentRuns.map((run) => (
              <li key={run.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{run.sourceFile}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(run.startedAt)}</p>
                </div>
                <StatusBadge status={run.status} />
                <span className="text-xs">
                  <strong>{run.found}</strong> found · <strong>{run.inserted}</strong> imported
                </span>
              </li>
            ))}
          </ul>
        </SectionCard>
        <SectionCard title="Coverage" subtitle="Live database">
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between">
              <dt>Cities</dt>
              <dd>{data.coverage.citiesTotal}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Data-quality issues</dt>
              <dd>{data.quality.issues}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Unmatched listings</dt>
              <dd>{data.quality.unmatched}</dd>
            </div>
          </dl>
        </SectionCard>
      </div>
      <SectionCard
        title="Latest Businesses"
        actionTo="/businesses"
        actionLabel="View all"
        bodyClassName="p-0"
      >
        <ul className="divide-y divide-border">
          {data.latestBusinesses.map((business) => (
            <li key={business.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <Link
                  to="/businesses/$businessId"
                  params={{ businessId: business.id }}
                  className="font-semibold hover:text-brand-blue"
                >
                  {business.name}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {business.localityName}, {business.countryCode} ·{" "}
                  {business.addressLine ?? "No address"}
                </p>
              </div>
              <span className="text-xs text-muted-foreground">
                {relativeTime(business.lastSeenAt)}
              </span>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
