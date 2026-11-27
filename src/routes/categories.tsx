import { createFileRoute } from "@tanstack/react-router";
import { LiveModuleTable } from "@/components/shared/live-module-table";

export const Route = createFileRoute("/categories")({
  component: () => (
    <LiveModuleTable
      module="categories"
      description="Category taxonomy with parent category and status"
    />
  ),
});
