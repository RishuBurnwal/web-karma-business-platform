import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { DuplicateActions } from "@/components/data-quality/duplicate-actions";
import { LiveModuleTable } from "@/components/shared/live-module-table";

export const Route = createFileRoute("/match-review")({ component: MatchReviewPage });

function MatchReviewPage() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [scanning, setScanning] = useState(false);
  const scan = async () => {
    setScanning(true);
    const response = await fetch("/api/data-quality/scan", { method: "POST" });
    setScanning(false);
    if (response.ok) {
      setRefreshKey((value) => value + 1);
      window.dispatchEvent(new Event("data-quality-updated"));
    }
  };
  return (
    <LiveModuleTable
      module="match-review"
      refreshKey={refreshKey}
      description="Candidates detected by exact phone, exact email, or normalized name across the live MySQL database"
      toolbar={
        <button
          disabled={scanning}
          onClick={() => void scan()}
          className="rounded-md bg-brand-blue px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {scanning ? "Scanning…" : "Scan for duplicates"}
        </button>
      }
      rowActions={(row, refresh) => <DuplicateActions row={row} refresh={refresh} />}
    />
  );
}
