import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";
export const Route = createFileRoute("/sources")({
  component: () => (
    <LiveModuleTable module="sources" description="Live source reference data and listing counts" />
  ),
});
