import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";
export const Route = createFileRoute("/scrape-runs")({
  component: () => (
    <LiveModuleTable module="scrape-runs" description="Live ingestion execution history" />
  ),
});
