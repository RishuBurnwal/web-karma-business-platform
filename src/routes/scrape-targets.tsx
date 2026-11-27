import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";
export const Route = createFileRoute("/scrape-targets")({
  component: () => <LiveModuleTable module="scrape-targets" description="Live scrape work queue" />,
});
