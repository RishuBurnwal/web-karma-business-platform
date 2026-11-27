import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";
export const Route = createFileRoute("/analytics/trends")({
  component: () => (
    <LiveModuleTable
      module="analytics-trends"
      description="Business discovery trend from the live database"
    />
  ),
});
