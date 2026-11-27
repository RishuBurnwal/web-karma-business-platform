import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";
export const Route = createFileRoute("/raw-records")({
  component: () => (
    <LiveModuleTable module="raw-records" description="Immutable imported raw-record index" />
  ),
});
