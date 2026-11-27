import { createFileRoute } from "@tanstack/react-router";
import { IssueActions } from "@/components/data-quality/issue-actions";
import { LiveModuleTable } from "@/components/shared/live-module-table";

export const Route = createFileRoute("/data-issues")({ component: DataIssuesPage });

function DataIssuesPage() {
  return (
    <LiveModuleTable
      module="data-issues"
      description="Missing canonical business fields detected in the live MySQL database"
      rowActions={(row, refresh) => <IssueActions row={row} refresh={refresh} />}
    />
  );
}
