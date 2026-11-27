import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";
export const Route = createFileRoute("/admin/activity-logs")({
  component: () => (
    <LiveModuleTable module="admin-activity-logs" description="Immutable server-side audit trail" />
  ),
});
