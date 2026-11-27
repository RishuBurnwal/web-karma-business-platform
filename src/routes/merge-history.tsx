import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";
export const Route = createFileRoute("/merge-history")({
  component: () => (
    <LiveModuleTable
      module="merge-history"
      description="Pending and approved duplicate pairs from the live MySQL database"
    />
  ),
});
