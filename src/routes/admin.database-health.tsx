import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { SectionCard } from "@/components/shared/section-card";

export const Route = createFileRoute("/admin/database-health")({ component: DatabaseHealthPage });
type Health = {
  ok: boolean;
  status: string;
  host: string;
  port: number;
  schema: string;
  checkedAt: string;
  latencyMs: number;
  error?: string;
  code?: string;
  version?: string;
  serverTime?: string;
  counts?: Record<string, number>;
};
function DatabaseHealthPage() {
  const query = useQuery({
    queryKey: ["database-health"],
    retry: false,
    queryFn: async (): Promise<Health> => {
      const response = await fetch("/api/database-health", { cache: "no-store" });
      const result = await response.json();
      if (!result.checkedAt)
        throw new Error(result.error ?? "Unable to reach the application server.");
      return result;
    },
  });
  const health = query.error ? undefined : query.data;
  return (
    <SectionCard
      title="Live SQL Health"
      subtitle="Checks MySQL when this page opens. Use Check now to refresh."
    >
      <div className="space-y-5" data-testid="sql-health">
        <button
          className="rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
        >
          {query.isFetching ? "Checking…" : "Check now"}
        </button>
        {query.error && (
          <p role="alert" className="text-destructive">
            {query.error.message}
          </p>
        )}
        {health && (
          <>
            <p
              role="status"
              className={
                health.ok ? "font-semibold text-green-700" : "font-semibold text-destructive"
              }
            >
              {health.ok ? "Connected to live MySQL" : "Live MySQL unavailable"}
            </p>
            {health.error && (
              <p role="alert" className="text-destructive">
                {health.error}
              </p>
            )}
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              {Object.entries({
                Server: `${health.host}:${health.port}`,
                Database: health.schema,
                "Last checked": new Date(health.checkedAt).toLocaleString(),
                "Check duration": `${health.latencyMs} ms`,
                ...(health.version
                  ? { Version: health.version, "Server time": health.serverTime }
                  : {}),
                ...(health.code ? { "Error code": health.code } : {}),
              }).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            {health.counts && (
              <div className="grid gap-4 sm:grid-cols-3">
                {Object.entries(health.counts).map(([label, count]) => (
                  <div key={label} className="rounded-lg border p-4">
                    <p className="capitalize">{label}</p>
                    <strong className="text-2xl">{Number(count).toLocaleString()}</strong>
                  </div>
                ))}
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              This check reads live records. Uploads commit only when “Verify with rollback” is
              unchecked.
            </p>
          </>
        )}
      </div>
    </SectionCard>
  );
}
