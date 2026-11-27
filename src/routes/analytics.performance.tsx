import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";
export const Route = createFileRoute("/analytics/performance")({
  component: () => (
    <LiveModuleTable
      module="analytics-performance"
      description="Scrape-run performance from the live database"
    />
  ),
});
