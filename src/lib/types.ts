export type AccentKey = "blue" | "green" | "violet" | "orange" | "red" | "teal" | "pink";
export type Role = "viewer" | "operator" | "admin";

export type Business = {
  id: string;
  publicId: string;
  name: string;
  categoryIds: string[];
  categoryNames: string[];
  websiteUrl: string | null;
  email: string | null;
  createdAt: string;
  updatedAt: string;
  localityId: string;
  localityName: string;
  admin1: string | null;
  countryCode: string;
  countryName: string;
  phone: string | null;
  websiteDomain: string | null;
  status: "active" | "inactive" | "closed" | "unknown" | "merged";
  firstSeenAt: string;
  lastSeenAt: string;
  addressLine: string | null;
  city: string | null;
  address: string | null;
  state: string | null;
  rating: number | null;
  googleRating: string | null;
  yelpRating: string | null;
  sources: { id: string; name: string; icon: string; color: AccentKey }[];
};
export type Category = {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  color: AccentKey;
  businessCount: number;
  localityCount: number;
};
export type DashboardData = {
  kpis: {
    key: string;
    label: string;
    value: number;
    display: string;
    accent: AccentKey;
    icon: string;
    href: string;
  }[];
  categories: { id: string; name: string; accent: AccentKey; count: number }[];
  countries: { code: string; name: string; count: number }[];
  recentRuns: {
    id: string;
    sourceFile: string;
    status: string;
    startedAt: string;
    found: number;
    inserted: number;
  }[];
  latestBusinesses: Business[];
  coverage: {
    citiesTotal: number;
    citiesScraped: number;
    overdue: number;
    freshnessDays: number;
    lastScrapedAt: string | null;
  };
  quality: { duplicates: number; mergeQueue: number; issues: number; unmatched: number };
};
