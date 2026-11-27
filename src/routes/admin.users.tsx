import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";
export const Route = createFileRoute("/admin/users")({
  component: () => (
    <LiveModuleTable module="admin-users" description="Persistent dashboard accounts" />
  ),
});
