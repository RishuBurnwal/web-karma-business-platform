import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";
export const Route = createFileRoute("/localities")({
  component: () => (
    <LiveModuleTable
      module="localities"
      description="Country, state/county, city, zip and timezone reference data"
    />
  ),
});
