import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Upload } from "lucide-react";
import { LiveModuleTable } from "@/components/shared/live-module-table";

export const Route = createFileRoute("/businesses/")({ component: BusinessesPage });

function BusinessesPage() {
  return (
    <LiveModuleTable
      module="businesses"
      description="Business records with category, geography, contact details and status"
      toolbar={
        <span className="ml-auto flex gap-2">
          <Link
            to="/imports"
            className="inline-flex items-center gap-2 rounded-md bg-brand-blue px-3 py-2 text-sm font-medium text-white"
          >
            <Upload className="size-4" /> Import CSV / Excel
          </Link>
          <Link
            to="/businesses/new"
            className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium"
          >
            <Plus className="size-4" /> New business
          </Link>
        </span>
      }
    />
  );
}
