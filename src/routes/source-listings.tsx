import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";
export const Route = createFileRoute("/source-listings")({
  component: () => (
    <LiveModuleTable
      module="source-listings"
      description="Per-source normalized business listings"
    />
  ),
});
