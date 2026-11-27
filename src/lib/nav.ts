/**
 * Restored from Backup UI. Routes are backed by the live MySQL database.
 * modules are restored; the sidebar remains the source of truth for the
 * complete product information architecture.
 */
export type NavItem = {
  to: string;
  label: string;
  icon: string;
  badge?: "duplicates" | "mergeQueue" | "issues";
  badgeAccent?: "violet" | "orange" | "red";
  adminOnly?: boolean;
};

export type NavGroup = { label?: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  { items: [{ to: "/", label: "Dashboard", icon: "LayoutDashboard" }] },
  {
    label: "Data Management",
    items: [
      { to: "/businesses", label: "Businesses", icon: "Building2" },
      { to: "/categories", label: "Categories", icon: "Tags" },
      { to: "/localities", label: "Locations", icon: "MapPinned" },
      { to: "/imports", label: "Import Data", icon: "Upload" },
      { to: "/sources", label: "Sources", icon: "Globe" },
      { to: "/source-listings", label: "Source Listings", icon: "ListTree" },
    ],
  },
  {
    label: "Scraping",
    items: [
      { to: "/scrape-targets", label: "Scrape Targets", icon: "Crosshair" },
      { to: "/scrape-runs", label: "Scrape Runs", icon: "Play" },
      { to: "/raw-records", label: "Raw Records", icon: "FileJson" },
    ],
  },
  {
    label: "Data Quality",
    items: [
      {
        to: "/match-review",
        label: "Duplicates",
        icon: "CopyCheck",
        badge: "duplicates",
        badgeAccent: "violet",
      },
      {
        to: "/merge-history",
        label: "Merge Queue",
        icon: "GitMerge",
        badge: "mergeQueue",
        badgeAccent: "orange",
      },
      {
        to: "/data-issues",
        label: "Data Issues",
        icon: "TriangleAlert",
        badge: "issues",
        badgeAccent: "red",
      },
    ],
  },
  {
    label: "Analytics",
    items: [
      { to: "/analytics/performance", label: "Performance", icon: "Activity" },
      { to: "/analytics/trends", label: "Trends & Growth", icon: "TrendingUp" },
      { to: "/analytics/coverage", label: "Coverage", icon: "Map" },
    ],
  },
  {
    label: "System",
    items: [
      { to: "/admin/database-health", label: "SQL Health", icon: "Activity", adminOnly: true },
      { to: "/admin/users", label: "Users", icon: "Users", adminOnly: true },
      { to: "/admin/activity-logs", label: "Activity Logs", icon: "ScrollText", adminOnly: true },
      { to: "/admin/settings", label: "Settings", icon: "Settings", adminOnly: true },
    ],
  },
];

export const PAGE_META: Record<string, { title: string; description: string }> = {
  "/admin/database-health": {
    title: "SQL Health",
    description: "Live MySQL connectivity and record counts",
  },
  "/": { title: "Dashboard", description: "Platform-wide scraping and data health overview" },
  "/businesses": {
    title: "Businesses",
    description: "Canonical business records across all sources",
  },
  "/categories": {
    title: "Categories",
    description: "Taxonomy driving scrape targets and reporting",
  },
  "/localities": { title: "Locations", description: "Geographic coverage dimensions" },
  "/sources": { title: "Sources", description: "Upstream data providers and their health" },
  "/source-listings": {
    title: "Source Listings",
    description: "Per-source records and their match state",
  },
  "/imports": { title: "Import Data", description: "Map and load CSV or Excel data into MySQL" },
  "/scrape-targets": {
    title: "Scrape Targets",
    description: "Source × category × locality work queue",
  },
  "/scrape-runs": { title: "Scrape Runs", description: "Execution history with per-run outcomes" },
  "/raw-records": { title: "Raw Records", description: "Immutable captured payloads (read-only)" },
  "/match-review": {
    title: "Match Review",
    description: "Duplicate candidates awaiting a decision",
  },
  "/merge-history": { title: "Merge History", description: "Audit trail of every merge performed" },
  "/data-issues": { title: "Data Issues", description: "Detected quality problems by entity" },
  "/analytics/performance": {
    title: "Performance",
    description: "Run throughput, duration and failure analytics",
  },
  "/analytics/trends": {
    title: "Trends & Growth",
    description: "Growth of businesses, listings and coverage",
  },
  "/analytics/coverage": {
    title: "Coverage",
    description: "Freshness of enabled targets by dimension",
  },
  "/admin/users": { title: "Users", description: "Accounts, roles and access state" },
  "/admin/activity-logs": {
    title: "Activity Logs",
    description: "Immutable record of privileged actions",
  },
  "/admin/settings": { title: "Settings", description: "Persistent application settings" },
};
