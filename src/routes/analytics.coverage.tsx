import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";
export const Route = createFileRoute("/analytics/coverage")({
  component: () => (
    <LiveModuleTable
      module="analytics-coverage"
      description="Country and locality coverage from the live database"
    />
  ),
});
