/** Discrete dimensions use exact matching; free text columns retain contains search. */
export const isDropdownColumn = (column: string) =>
  /^(category|categories|parentcategories|country|state|stateabbr|city|status|timezone|severity|active|enabled|role|source|source_type|source_status|entity_type|match_status|parse_status|processing_status)$/i.test(
    column,
  );

export const moduleDateColumns: Record<string, string> = {
  sources: "created_at",
  "source-listings": "created_at",
  "scrape-targets": "created_at",
  "scrape-runs": "created_at",
  "raw-records": "created_at",
  "match-review": "Created",
  "merge-history": "Created",
  "data-issues": "Detected",
  "analytics-trends": "Date",
  "admin-users": "created_at",
  "admin-activity-logs": "created_at",
};
