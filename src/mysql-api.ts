/* eslint-disable @typescript-eslint/no-explicit-any -- JSON request bodies and mysql2 insert headers cross this runtime boundary. */
/* MySQL is the sole runtime data source. All identifiers below are fixed allow-listed values. */
import type { PoolConnection, RowDataPacket, ExecuteValues } from "mysql2/promise";
import { applyImport, validateImport } from "./lib/import-businesses.server";
import { execute, mysqlPool, rows, transaction } from "./lib/database";
import { databaseHealth } from "./lib/database-health.server";

import { isDropdownColumn, moduleDateColumns } from "./lib/module-filters";
import { countryFilterOptions, WORLD_COUNTRIES } from "./lib/world-countries";

const accents = ["blue", "green", "violet", "orange", "red", "teal", "pink"] as const;
const BUSINESS_FIELDS = new Set([
  "canonical_name",
  "address_line_1",
  "primary_phone",
  "website_url",
  "primary_email",
  "locality_id",
  "status",
]);
const QUALITY_FIELDS = new Set([
  "locality_id",
  "address_line_1",
  "postal_code",
  "primary_phone",
  "phone_e164",
  "website_url",
  "primary_email",
]);
const toText = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const normalize = (value: string) =>
  value
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const domain = (value: string) => {
  try {
    return new URL(value.startsWith("http") ? value : `https://${value}`).hostname.replace(
      /^www\./,
      "",
    );
  } catch {
    return null;
  }
};
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });

async function actorId(connection?: PoolConnection) {
  const query = "SELECT id FROM dashboard_users WHERE email='admin@local' LIMIT 1";
  if (connection) {
    const [result] = await connection.execute<RowDataPacket[]>(query);
    return result[0]?.["id"] == null ? null : Number(result[0]["id"]);
  }
  return (await rows(query))[0]?.["id"] ?? null;
}

async function audit(
  connection: PoolConnection,
  action: string,
  entityType: string,
  entityId: string,
  details: unknown,
) {
  await connection.execute(
    "INSERT INTO activity_logs(actor_user_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?)",
    [await actorId(connection), action, entityType, entityId, JSON.stringify(details ?? {})],
  );
}

const COMPLETENESS_SQL = `(CASE WHEN canonical_name<>'' THEN 1 ELSE 0 END +
  CASE WHEN locality_id IS NOT NULL THEN 1 ELSE 0 END + CASE WHEN address_line_1 IS NOT NULL AND address_line_1<>'' THEN 1 ELSE 0 END +
  CASE WHEN address_line_2 IS NOT NULL AND address_line_2<>'' THEN 1 ELSE 0 END + CASE WHEN postal_code IS NOT NULL AND postal_code<>'' THEN 1 ELSE 0 END +
  CASE WHEN latitude IS NOT NULL THEN 1 ELSE 0 END + CASE WHEN longitude IS NOT NULL THEN 1 ELSE 0 END +
  CASE WHEN primary_phone IS NOT NULL AND primary_phone<>'' THEN 1 ELSE 0 END + CASE WHEN phone_e164 IS NOT NULL AND phone_e164<>'' THEN 1 ELSE 0 END +
  CASE WHEN website_url IS NOT NULL AND website_url<>'' THEN 1 ELSE 0 END + CASE WHEN website_domain IS NOT NULL AND website_domain<>'' THEN 1 ELSE 0 END +
  CASE WHEN primary_email IS NOT NULL AND primary_email<>'' THEN 1 ELSE 0 END)`;

async function enrichedBusiness(id: number, connection?: PoolConnection) {
  const sql = `SELECT b.*,${COMPLETENESS_SQL} completeness,
    (SELECT COUNT(*) FROM source_listings sl WHERE sl.business_id=b.id) listing_count,
    (SELECT COUNT(*) FROM business_categories bc WHERE bc.business_id=b.id) category_count
    FROM businesses b WHERE b.id=?`;
  if (connection) {
    const [result] = await connection.execute<RowDataPacket[]>(`${sql} FOR UPDATE`, [id]);
    return result[0];
  }
  return (await rows(sql, [id]))[0];
}

function recommendedPair(
  first: RowDataPacket,
  second: RowDataPacket,
): [RowDataPacket, RowDataPacket] {
  const score = (row: RowDataPacket) =>
    Number(row["completeness"]) + Number(row["listing_count"]) + Number(row["category_count"]);
  return score(first) > score(second) ||
    (score(first) === score(second) && Number(first["id"]) < Number(second["id"]))
    ? [first, second]
    : [second, first];
}

async function scanDataQuality() {
  return transaction(async (connection) => {
    const candidateQueries = [
      {
        key: "phone",
        score: 0.99,
        grouping: "phone_e164",
        where: "phone_e164 IS NOT NULL AND phone_e164<>''",
      },
      {
        key: "email",
        score: 0.98,
        grouping: "LOWER(primary_email)",
        where: "primary_email IS NOT NULL AND primary_email<>''",
      },
      {
        key: "name",
        score: 0.8,
        grouping: "normalized_name",
        where: "normalized_name<>''",
      },
    ];
    for (const candidate of candidateQueries) {
      await connection.execute(
        `INSERT IGNORE INTO business_match_candidates
          (business_a_id,business_b_id,match_score,signals_json)
         SELECT a.id,b.id,?,JSON_OBJECT('matchedBy',?,'exact',true)
         FROM businesses a JOIN businesses b
           ON b.id>a.id AND ${candidate.grouping.replaceAll("primary_email", "a.primary_email").replaceAll("phone_e164", "a.phone_e164").replaceAll("normalized_name", "a.normalized_name")}
             =${candidate.grouping.replaceAll("primary_email", "b.primary_email").replaceAll("phone_e164", "b.phone_e164").replaceAll("normalized_name", "b.normalized_name")}
         WHERE a.status<>'merged' AND b.status<>'merged'
           AND ${candidate.where.replaceAll("phone_e164", "a.phone_e164").replaceAll("primary_email", "a.primary_email").replaceAll("normalized_name", "a.normalized_name")}
           AND ${candidate.where.replaceAll("phone_e164", "b.phone_e164").replaceAll("primary_email", "b.primary_email").replaceAll("normalized_name", "b.normalized_name")}`,
        [candidate.score, candidate.key],
      );
    }

    await connection.execute(
      "DELETE FROM data_issues WHERE entity_type='business' AND issue_type LIKE 'missing:%' AND status='open'",
    );
    for (const field of QUALITY_FIELDS) {
      const missing =
        field === "locality_id"
          ? `b.\`${field}\` IS NULL`
          : `(b.\`${field}\` IS NULL OR b.\`${field}\`='')`;
      const severity = ["locality_id", "primary_phone"].includes(field) ? "high" : "medium";
      await connection.execute(
        `INSERT IGNORE INTO data_issues(entity_type,entity_id,issue_type,severity,status)
         SELECT 'business',CAST(b.id AS CHAR),? ,?,'open' FROM businesses b
         WHERE b.status<>'merged' AND ${missing}`,
        [`missing:${field}`, severity],
      );
    }
    const [summary] = await connection.execute<RowDataPacket[]>(`SELECT
      (SELECT COUNT(*) FROM business_match_candidates WHERE status='pending') duplicateCandidates,
      (SELECT COUNT(*) FROM data_issues WHERE status='open') missingCells`);
    await audit(connection, "data_quality.scan", "system", "businesses", summary[0]);
    return {
      duplicateCandidates: Number(summary[0]?.["duplicateCandidates"] ?? 0),
      missingCells: Number(summary[0]?.["missingCells"] ?? 0),
    };
  });
}

/** The grid ID is the businesses primary key, with no display-only rewrite. */
const publicIdSql = "CAST(b.id AS CHAR)";
const phoneDigits = "REGEXP_REPLACE(IFNULL(b.primary_phone, ''), '[^0-9]', '')";
const phoneNational = `IF(CHAR_LENGTH(${phoneDigits}) = 11 AND LEFT(${phoneDigits}, 1) = '1', SUBSTRING(${phoneDigits}, 2), ${phoneDigits})`;
const phoneSql = `CASE WHEN CHAR_LENGTH(${phoneNational}) = 10 THEN CONCAT('(', LEFT(${phoneNational}, 3), ') ', SUBSTRING(${phoneNational}, 4, 3), '-', RIGHT(${phoneNational}, 4)) ELSE NULLIF(b.primary_phone, '') END`;
const sourceScore = (rating: string, review: string) =>
  `CASE WHEN b.\`${rating}\` IS NULL THEN NULL ELSE CONCAT(FORMAT(b.\`${rating}\`, 1), ' (', COALESCE(b.\`${review}\`, 0), ')') END`;

const BUSINESS_SELECT = `SELECT b.id,b.canonical_name AS name,b.locality_id AS localityId,
  ${publicIdSql} AS publicId,
  COALESCE(l.locality_name,'Unresolved') AS localityName,COALESCE(l.state_name,l.admin1_code) AS admin1,
  COALESCE(l.state_name,l.admin1_code) AS state,
  COALESCE(c.iso2,'--') AS countryCode,COALESCE(c.name,'Unresolved') AS countryName,
  ${phoneSql} AS phone,b.website_domain AS websiteDomain,b.website_url AS websiteUrl,b.primary_email AS email,b.created_at AS createdAt,b.updated_at AS updatedAt,b.status,
  b.first_seen_at AS firstSeenAt,b.last_seen_at AS lastSeenAt,b.address_line_1 AS addressLine,
  NULLIF(l.locality_name, '') AS city,
  NULLIF(CONCAT_WS(', ', NULLIF(b.address_line_1,''), NULLIF(b.address_line_2,'')), '') AS address,
  b.\`Google_Ratings\` AS rating,
  ${sourceScore("Google_Ratings", "Google_Review")} AS googleRating,
  ${sourceScore("Yelp_Rating", "Yelp_Review")} AS yelpRating
  FROM businesses b LEFT JOIN localities l ON l.id=b.locality_id LEFT JOIN countries c ON c.id=l.country_id`;

async function presentBusiness(row: RowDataPacket) {
  const [categories, sources] = await Promise.all([
    rows(
      "SELECT CAST(c.id AS CHAR) id,c.name FROM business_categories bc JOIN categories c ON c.id=bc.category_id WHERE bc.business_id=?",
      [row["id"]],
    ),
    rows(
      "SELECT DISTINCT CAST(s.id AS CHAR) id,s.name FROM source_listings sl JOIN sources s ON s.id=sl.source_id WHERE sl.business_id=?",
      [row["id"]],
    ),
  ]);
  return {
    ...row,
    id: String(row["id"]),
    localityId: row["localityId"] == null ? "" : String(row["localityId"]),
    rating: row["rating"] == null ? null : Number(row["rating"]),
    categoryIds: categories.map((item) => String(item["id"])),
    categoryNames: categories.map((item) => String(item["name"])),
    sources: sources.map((source) => ({
      id: String(source["id"]),
      name: String(source["name"]),
      icon: "Globe",
      color:
        accents[
          [...String(source["name"])].reduce((sum, char) => sum + char.charCodeAt(0), 0) %
            accents.length
        ],
    })),
  };
}

async function dashboard() {
  const [countRows, categoryRows, countryRows, businessRows, runRows, unmatchedRows, qualityRows] =
    await Promise.all([
      rows(
        `SELECT (SELECT COUNT(*) FROM businesses) businesses,(SELECT COUNT(*) FROM source_listings) listings,(SELECT COUNT(*) FROM localities) localities,(SELECT COUNT(*) FROM scrape_runs) runs`,
      ),
      rows(
        "SELECT CAST(c.id AS CHAR) id,c.name,COUNT(bc.business_id) count FROM categories c LEFT JOIN business_categories bc ON bc.category_id=c.id GROUP BY c.id,c.name ORDER BY count DESC LIMIT 10",
      ),
      rows(
        "SELECT c.iso2 code,c.name,COUNT(b.id) count FROM countries c LEFT JOIN localities l ON l.country_id=c.id LEFT JOIN businesses b ON b.locality_id=l.id GROUP BY c.id,c.iso2,c.name ORDER BY count DESC",
      ),
      rows(`${BUSINESS_SELECT} ORDER BY b.first_seen_at DESC LIMIT 7`),
      rows(
        "SELECT CAST(sr.id AS CHAR) id,CONCAT(s.name,' / ',c.name,' / ',l.locality_name) sourceFile,sr.status,sr.started_at startedAt,sr.records_found found,sr.records_inserted inserted FROM scrape_runs sr JOIN scrape_targets st ON st.id=sr.scrape_target_id JOIN sources s ON s.id=st.source_id JOIN categories c ON c.id=st.category_id JOIN localities l ON l.id=st.locality_id ORDER BY sr.created_at DESC LIMIT 6",
      ),
      rows("SELECT COUNT(*) count FROM source_listings WHERE match_status='unmatched'"),
      rows(`SELECT
        (SELECT COUNT(*) FROM business_match_candidates WHERE status='pending') duplicates,
        (SELECT COUNT(*) FROM business_match_candidates WHERE status IN ('approved','pending')) mergeQueue,
        (SELECT COUNT(*) FROM data_issues WHERE status='open') issues`),
    ]);
  const count = countRows[0]!;
  const latestBusinesses = await Promise.all(businessRows.map(presentBusiness));
  const kpi = (
    key: string,
    label: string,
    value: unknown,
    accent: string,
    icon: string,
    href: string,
  ) => ({
    key,
    label,
    value: Number(value),
    display: Number(value).toLocaleString(),
    accent,
    icon,
    href,
  });
  return {
    kpis: [
      kpi(
        "businesses",
        "Total Businesses",
        count["businesses"],
        "blue",
        "Building2",
        "/businesses",
      ),
      kpi(
        "listings",
        "Source Listings",
        count["listings"],
        "green",
        "ListTree",
        "/source-listings",
      ),
      kpi("cities", "Cities Covered", count["localities"], "violet", "MapPinned", "/localities"),
      kpi("runs", "Scrape Runs", count["runs"], "orange", "Play", "/scrape-runs"),
    ],
    categories: categoryRows.map((row, index) => ({
      ...row,
      id: String(row["id"]),
      count: Number(row["count"]),
      accent: accents[index % accents.length],
    })),
    countries: countryRows.map((row) => ({ ...row, count: Number(row["count"]) })),
    recentRuns: runRows.map((row) => ({
      ...row,
      id: String(row["id"]),
      found: Number(row["found"]),
      inserted: Number(row["inserted"]),
    })),
    latestBusinesses,
    coverage: {
      citiesTotal: Number(count["localities"]),
      citiesScraped: Number(count["localities"]),
      overdue: 0,
      freshnessDays: 14,
      lastScrapedAt: null,
    },
    quality: {
      duplicates: Number(qualityRows[0]?.["duplicates"] ?? 0),
      mergeQueue: Number(qualityRows[0]?.["mergeQueue"] ?? 0),
      issues: Number(qualityRows[0]?.["issues"] ?? 0),
      unmatched: Number(unmatchedRows[0]?.["count"] ?? 0),
    },
  };
}

type Module = {
  title: string;
  table?: string;
  sql?: string;
  labels?: Record<string, string>;
  /** Adds a leading "srNo" column. It counts the current result, separate from any id. */
  serial?: boolean;
  businessIdColumn?: string;
};
const modules: Record<string, Module> = {
  businesses: {
    title: "Businesses",
    businessIdColumn: "id",
    serial: true,
    labels: {
      srNo: "S. No.",
      publicId: "ID",
      businessName: "Business Name",
      category: "Category",
      website: "Website",
      phone: "Phone",
      email: "Email",
      googleRating: "Google",
      yelpRating: "Yelp",
      country: "Country",
      state: "State",
      city: "City",
      address: "Address",
      status: "Status",
      comment: "Comment",
      createdAt: "Created at",
      updatedAt: "Updated at",
    },
    sql: `SELECT b.id,
      ${publicIdSql} publicId,
      b.canonical_name businessName,
      (SELECT GROUP_CONCAT(ca.name ORDER BY ca.name SEPARATOR ', ') FROM business_categories bc JOIN categories ca ON ca.id=bc.category_id WHERE bc.business_id=b.id) category,
      b.website_url website,
      ${phoneSql} phone,
      b.primary_email email,
      ${sourceScore("Google_Ratings", "Google_Review")} googleRating,
      ${sourceScore("Yelp_Rating", "Yelp_Review")} yelpRating,
      b.\`Google_Review\` googleReviewCount,
      b.\`Yelp_Review\` yelpReviewCount,
      b.row_highlight highlight,
      NULLIF(b.Comments, '') comment,
      c.name country,
      COALESCE(l.state_name,l.admin1_code) state,
      NULLIF(l.locality_name, '') city,
      NULLIF(CONCAT_WS(', ', NULLIF(b.address_line_1,''), NULLIF(b.address_line_2,'')), '') address,
      CASE WHEN b.status='active' THEN 'active' ELSE 'inactive' END status,
      DATE_FORMAT(b.created_at, '%Y-%m-%d %H:%i:%s') createdAt,
      DATE_FORMAT(b.updated_at, '%Y-%m-%d %H:%i:%s') updatedAt
      FROM businesses b LEFT JOIN localities l ON l.id=b.locality_id LEFT JOIN countries c ON c.id=l.country_id
      WHERE b.status<>'merged' ORDER BY b.id`,
  },
  categories: {
    title: "Categories",
    labels: { parentCategories: "Parent Categories", categories: "Categories" },
    sql: `SELECT p.name parentCategories,c.name categories FROM categories c LEFT JOIN categories p ON p.id=c.parent_id ORDER BY c.name`,
  },
  localities: {
    title: "Locations",
    serial: true,
    labels: {
      srNo: "Sr. No",
      country: "Country",
      state: "State/County",
      stateAbbr: "State Abbr.",
      city: "City",
      zipCode: "ZipCode",
      population: "Population",
      timezone: "Timezone",
    },
    sql: `SELECT c.name country,COALESCE(l.state_name,l.admin2_name,l.admin1_code) state,l.admin1_code stateAbbr,l.locality_name city,l.postal_code_hint zipCode,l.population,l.timezone FROM localities l JOIN countries c ON c.id=l.country_id ORDER BY l.id`,
  },
  sources: { title: "Sources", table: "sources" },
  "source-listings": {
    title: "Source Listings",
    businessIdColumn: "business_id",
    sql: `SELECT s.name source,b.canonical_name business_name,
      (SELECT GROUP_CONCAT(ca.name ORDER BY ca.name SEPARATOR ', ') FROM business_categories bc JOIN categories ca ON ca.id=bc.category_id WHERE bc.business_id=b.id) category,
      c.name country,COALESCE(l.state_name,l.admin1_code) state,l.locality_name city,sl.*
      FROM source_listings sl LEFT JOIN businesses b ON b.id=sl.business_id LEFT JOIN sources s ON s.id=sl.source_id
      LEFT JOIN localities l ON l.id=b.locality_id LEFT JOIN countries c ON c.id=l.country_id`,
  },
  "scrape-targets": {
    title: "Scrape Targets",
    sql: `SELECT s.name source,ca.name category,c.name country,COALESCE(l.state_name,l.admin1_code) state,l.locality_name city,st.*
      FROM scrape_targets st LEFT JOIN sources s ON s.id=st.source_id LEFT JOIN categories ca ON ca.id=st.category_id
      LEFT JOIN localities l ON l.id=st.locality_id LEFT JOIN countries c ON c.id=l.country_id`,
  },
  "scrape-runs": {
    title: "Scrape Runs",
    sql: `SELECT s.name source,ca.name category,c.name country,COALESCE(l.state_name,l.admin1_code) state,l.locality_name city,sr.*
      FROM scrape_runs sr LEFT JOIN scrape_targets st ON st.id=sr.scrape_target_id LEFT JOIN sources s ON s.id=st.source_id
      LEFT JOIN categories ca ON ca.id=st.category_id LEFT JOIN localities l ON l.id=st.locality_id LEFT JOIN countries c ON c.id=l.country_id`,
  },
  "raw-records": {
    title: "Raw Records",
    sql: `SELECT s.name source,ca.name category,c.name country,COALESCE(l.state_name,l.admin1_code) state,l.locality_name city,rr.*
      FROM raw_scrape_records rr LEFT JOIN scrape_runs sr ON sr.id=rr.scrape_run_id LEFT JOIN scrape_targets st ON st.id=sr.scrape_target_id
      LEFT JOIN sources s ON s.id=st.source_id LEFT JOIN categories ca ON ca.id=st.category_id
      LEFT JOIN localities l ON l.id=st.locality_id LEFT JOIN countries c ON c.id=l.country_id`,
  },
  "match-review": {
    title: "Detected Duplicates",
    sql: `SELECT mc.id ID,mc.business_a_id Business_A_ID,a.canonical_name Business_A,
      mc.business_b_id Business_B_ID,b.canonical_name Business_B,mc.match_score Score,
      JSON_UNQUOTE(JSON_EXTRACT(mc.signals_json,'$.matchedBy')) Matched_By,
      mc.status Status,mc.created_at Created
      FROM business_match_candidates mc JOIN businesses a ON a.id=mc.business_a_id JOIN businesses b ON b.id=mc.business_b_id
      ORDER BY mc.match_score DESC,mc.created_at DESC`,
  },
  "merge-history": {
    title: "Merge Queue",
    sql: `SELECT mc.id ID,mc.business_a_id Business_A_ID,a.canonical_name Business_A,
      mc.business_b_id Business_B_ID,b.canonical_name Business_B,mc.match_score Score,
      JSON_UNQUOTE(JSON_EXTRACT(mc.signals_json,'$.matchedBy')) Matched_By,
      mc.status Status,mc.created_at Created
      FROM business_match_candidates mc JOIN businesses a ON a.id=mc.business_a_id JOIN businesses b ON b.id=mc.business_b_id
      WHERE mc.status IN ('pending','approved')
      ORDER BY mc.match_score DESC,mc.created_at DESC`,
  },
  "data-issues": {
    title: "Missing Business Data",
    sql: `SELECT di.id ID,CAST(di.entity_id AS UNSIGNED) Business_ID,b.canonical_name Business,
      REPLACE(di.issue_type,'missing:','') Missing_Field,di.severity Severity,di.status Status,
      di.detected_at Detected FROM data_issues di JOIN businesses b ON b.id=CAST(di.entity_id AS UNSIGNED)
      ORDER BY FIELD(di.severity,'high','medium','low'),di.detected_at DESC`,
  },
  "analytics-performance": {
    title: "Performance",
    sql: "SELECT status Status,COUNT(*) Runs,SUM(records_found) Found,SUM(records_inserted) Imported,SUM(records_failed) Failed FROM scrape_runs GROUP BY status",
  },
  "analytics-trends": {
    title: "Trends & Growth",
    sql: "SELECT DATE(first_seen_at) Date,COUNT(*) `Businesses discovered` FROM businesses GROUP BY DATE(first_seen_at) ORDER BY Date DESC LIMIT 90",
  },
  "analytics-coverage": {
    title: "Coverage",
    sql: "SELECT c.name Country,COUNT(DISTINCT l.id) Localities,COUNT(b.id) Businesses FROM countries c LEFT JOIN localities l ON l.country_id=c.id LEFT JOIN businesses b ON b.locality_id=l.id GROUP BY c.id,c.name ORDER BY Businesses DESC",
  },
  "admin-users": { title: "Users", table: "dashboard_users" },
  "admin-activity-logs": { title: "Activity Logs", table: "activity_logs" },
};

async function moduleData(moduleName: string, url: URL) {
  const definition = modules[moduleName];
  if (!definition) return null;
  const exporting = url.searchParams.get("export") === "1";
  const base = definition.sql ?? `SELECT * FROM \`${definition.table}\``;
  const [, fields] = await mysqlPool.query<RowDataPacket[]>(
    `SELECT * FROM (${base}) dataset LIMIT 0`,
  );
  const columns = (
    definition.labels ? Object.keys(definition.labels) : fields.map((field) => field.name)
  ).filter((column) => column !== "srNo" && !/password|secret|token/i.test(column));
  const dropdowns = columns.filter(isDropdownColumn);
  let filters: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(url.searchParams.get("filters") ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      filters = parsed as Record<string, unknown>;
  } catch {
    /* Ignore invalid filter JSON; identifiers are allow-listed. */
  }
  const search = toText(url.searchParams.get("q") ?? "");
  const whereFor = (excluded: string[] = []) => {
    const clauses: string[] = [];
    const values: ExecuteValues[] = [];
    const dateColumn = moduleDateColumns[moduleName];
    const fromDate = url.searchParams.get("from") ?? "";
    const toDate = url.searchParams.get("to") ?? "";
    if (dateColumn && columns.includes(dateColumn)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
        clauses.push(`dataset.\`${dateColumn}\` >= ?`);
        values.push(fromDate);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
        clauses.push(`dataset.\`${dateColumn}\` < DATE_ADD(?, INTERVAL 1 DAY)`);
        values.push(toDate);
      }
    }
    if (search) {
      if (moduleName === "businesses" && /^\d+$/.test(search)) {
        clauses.push("CAST(dataset.`publicId` AS UNSIGNED) = ?");
        values.push(Number(search));
      } else {
        clauses.push(
          `(${columns.map((column) => `CAST(dataset.\`${column}\` AS CHAR) LIKE ?`).join(" OR ")})`,
        );
        values.push(...columns.map(() => `%${search}%`));
      }
    }
    for (const [column, raw] of Object.entries(filters)) {
      const value = toText(raw);
      if (!value || !columns.includes(column) || excluded.includes(column)) continue;
      const reviewCountColumn =
        column === "googleRating" ? "googleReviewCount" : column === "yelpRating" ? "yelpReviewCount" : "";
      if (definition.businessIdColumn && column === "category") {
        clauses.push(
          `EXISTS (SELECT 1 FROM business_categories bc JOIN categories ca ON ca.id=bc.category_id WHERE bc.business_id=dataset.\`${definition.businessIdColumn}\` AND ca.name=?)`,
        );
        values.push(value);
      } else if (reviewCountColumn) {
        if (/^\d+$/.test(value)) {
          clauses.push(`dataset.\`${reviewCountColumn}\` = ?`);
          values.push(Number(value));
        } else {
          clauses.push("1 = 0");
        }
      } else if (column === "publicId") {
        if (/^\d+$/.test(value)) {
          clauses.push("CAST(dataset.`publicId` AS UNSIGNED) = ?");
          values.push(Number(value));
        } else {
          clauses.push("1 = 0");
        }
      } else {
        clauses.push(
          `CAST(dataset.\`${column}\` AS CHAR) ${isDropdownColumn(column) ? "=" : "LIKE"} ?`,
        );
        values.push(isDropdownColumn(column) ? value : `%${value}%`);
      }
    }
    return { sql: clauses.length ? ` WHERE ${clauses.join(" AND ")}` : "", values };
  };
  const where = whereFor();
  const from = ` FROM (${base}) dataset`;
  const totalRows = await rows(`SELECT COUNT(*) total${from}${where.sql}`, where.values);
  const total = Number(totalRows[0]?.["total"] ?? 0);
  const pageSize = Math.min(
    500,
    Math.max(1, Math.floor(Number(url.searchParams.get("pageSize") ?? 25) || 25)),
  );
  const page = exporting
    ? 0
    : Math.min(
        Math.max(0, Math.floor(Number(url.searchParams.get("page") ?? 0) || 0)),
        Math.max(0, Math.ceil(total / pageSize) - 1),
      );
  const requestedSort = url.searchParams.get("sort") ?? "";
  const defaultSort =
    moduleName === "businesses" && columns.includes("businessName") ? "businessName" : columns[0]!;
  const sort = columns.includes(requestedSort) ? requestedSort : defaultSort;
  const direction = url.searchParams.get("dir") === "desc" ? "DESC" : "ASC";
  const reviewCountSort =
    sort === "googleRating" ? "googleReviewCount" : sort === "yelpRating" ? "yelpReviewCount" : "";
  const orderBy = reviewCountSort
    ? `dataset.\`${reviewCountSort}\` IS NULL, dataset.\`${reviewCountSort}\` ${direction}`
    : sort === "publicId"
      ? `CAST(dataset.\`publicId\` AS UNSIGNED) ${direction}`
      : sort === "businessName"
        ? `dataset.\`businessName\` ${direction}, CAST(dataset.\`publicId\` AS UNSIGNED) ASC`
        : `dataset.\`${sort}\` ${direction}`;
  const selected = [...(moduleName === "businesses" ? ["id", "highlight"] : []), ...columns]
    .map((c) => `dataset.\`${c}\``)
    .join(",");
  const result = await rows(
    `SELECT ${selected}${from}${where.sql} ORDER BY ${orderBy}${exporting ? "" : " LIMIT ? OFFSET ?"}`,
    exporting ? where.values : [...where.values, pageSize, page * pageSize],
  );
  const filterOptions: Record<string, string[]> = {};
  if (!exporting) {
    // Geography cascades downward; other facets retain the available alternatives.
    for (const column of dropdowns) {
      const exclude =
        column.toLowerCase() === "country"
          ? [column, "state", "stateAbbr", "city"]
          : /^(state|stateabbr)$/i.test(column)
            ? [column, "city"]
            : [column];
      const facetWhere = whereFor(exclude);
      const category = Boolean(definition.businessIdColumn) && column === "category";
      const expression = category ? "ca.name" : `CAST(dataset.\`${column}\` AS CHAR)`;
      const join = category
        ? ` JOIN business_categories bc ON bc.business_id=dataset.\`${definition.businessIdColumn}\` JOIN categories ca ON ca.id=bc.category_id`
        : "";
      const options = await rows(
        `SELECT DISTINCT ${expression} value${from}${join}${facetWhere.sql} ORDER BY value`,
        facetWhere.values,
      );
      const values = options.map((row) => toText(row["value"])).filter(Boolean);
      filterOptions[column] =
        column.toLowerCase() === "country" ? countryFilterOptions(values) : values;
    }
  }
  return {
    title: definition.title,
    columns: definition.serial ? ["srNo", ...columns] : columns,
    labels:
      definition.labels ??
      Object.fromEntries(
        columns.map((column) => [
          column,
          column.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
        ]),
      ),
    rows: definition.serial
      ? result.map((row, index) => ({
          ...row,
          srNo: page * pageSize + index + 1,
        }))
      : result,
    total,
    page,
    pageSize,
    filterOptions,
  };
}

async function businesses(url: URL) {
  const q = toText(url.searchParams.get("q") ?? "");
  const status = toText(url.searchParams.get("status") ?? "");
  const localityId = Number(url.searchParams.get("localityId") ?? 0);
  const categoryId = Number(url.searchParams.get("categoryId") ?? 0);
  const limit = Math.min(250, Math.max(1, Number(url.searchParams.get("limit") ?? 100) || 100));
  const result = await rows(
    `${BUSINESS_SELECT} WHERE (?='' OR b.canonical_name LIKE CONCAT('%',?,'%') OR b.primary_phone LIKE CONCAT('%',?,'%')) AND (?='' OR b.status=?) AND (?=0 OR b.locality_id=?) AND (?=0 OR EXISTS(SELECT 1 FROM business_categories bc WHERE bc.business_id=b.id AND bc.category_id=?)) ORDER BY b.last_seen_at DESC LIMIT ?`,
    [q, q, q, status, status, localityId, localityId, categoryId, categoryId, limit],
  );
  return { rows: await Promise.all(result.map(presentBusiness)), total: result.length };
}

async function saveBusinessGrid(updates: Record<string, unknown>[]) {
  const parseScore = (value: unknown, label: string) => {
    const text = toText(value);
    if (!text) return { rating: null as number | null, reviews: null as number | null };
    const match = text.match(/^(\d+(?:\.\d+)?)\s*\((\d+)\)$/);
    if (!match)
      throw new Error(`${label} must look like 4.8 (43). The number in parentheses is the review count.`);
    const rating = Number(match[1]);
    const reviews = Number(match[2]);
    if (rating < 0 || rating > 5 || !Number.isInteger(reviews) || reviews < 0)
      throw new Error(`${label} rating must be from 0 to 5 and the review count must be a whole number.`);
    return { rating, reviews };
  };
  const parseWhen = (value: unknown, label: string) => {
    const match = toText(value)
      .replace("T", " ")
      .match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})(?::(\d{2}))?$/);
    if (!match) throw new Error(`${label} needs a valid date and time.`);
    return `${match[1]} ${match[2]}:${match[3] ?? "00"}`;
  };
  await transaction(async (connection) => {
    for (const row of updates) {
      const id = Number(row["id"]);
      if (!Number.isInteger(id) || id <= 0) throw new Error("Each edit needs the database id.");
      const [found] = await connection.execute<RowDataPacket[]>("SELECT * FROM businesses WHERE id=?", [id]);
      const existing = found[0];
      if (!existing || existing["status"] === "merged") throw new Error(`Business ${id} is not an active record.`);
      const name = toText(row["businessName"]);
      if (!name) throw new Error(`Business ${id} needs a name.`);
      let status = toText(row["status"]) || "active";
      if (!["active", "inactive"].includes(status)) throw new Error("Status must be active or inactive.");
      if (status === "inactive" && !["active", "inactive"].includes(String(existing["status"])))
        status = String(existing["status"]);
      const google = parseScore(row["googleRating"], "Google");
      const yelp = parseScore(row["yelpRating"], "Yelp");
      const createdAt = parseWhen(row["createdAt"], "Created at");
      const updatedAt = parseWhen(row["updatedAt"], "Updated at");
      const highlight = toText(row["highlight"]);
      if (highlight && !["green", "yellow", "red"].includes(highlight))
        throw new Error("Highlight must be green, yellow, or red.");
      const country = toText(row["country"]);
      const state = toText(row["state"]);
      const city = toText(row["city"]);
      let localityId: number | null = existing["locality_id"] == null ? null : Number(existing["locality_id"]);
      if (!city && !state && !country) localityId = null;
      else if (city || state || country) {
        const [places] = await connection.execute<RowDataPacket[]>(
          `SELECT l.id FROM localities l JOIN countries c ON c.id=l.country_id
           WHERE c.name=? AND l.locality_name=? AND COALESCE(l.state_name,l.admin1_code,'')=? LIMIT 1`,
          [country, city, state],
        );
        if (!places[0]) throw new Error(`No location matches ${city || "that city"}, ${state || "that state"}, ${country || "that country"}.`);
        localityId = Number(places[0]["id"]);
      }
      const phone = toText(row["phone"]) || null;
      const digits = (phone ?? "").replace(/\D/g, "");
      const e164 = digits.length === 10 ? `+1${digits}` : digits.length === 11 && digits.startsWith("1") ? `+${digits}` : null;
      if (phone) {
        const [taken] = await connection.execute<RowDataPacket[]>(
          "SELECT id FROM businesses WHERE primary_phone=? AND id<>? LIMIT 1",
          [phone, id],
        );
        if (taken[0]) throw new Error(`Phone ${phone} is already used by business ${taken[0]["id"]}.`);
      }
      const website = toText(row["website"]) || null;
      const category = toText(row["category"]);
      const [currentCategory] = await connection.execute<RowDataPacket[]>(
        "SELECT GROUP_CONCAT(ca.name ORDER BY ca.name SEPARATOR ', ') name FROM business_categories bc JOIN categories ca ON ca.id=bc.category_id WHERE bc.business_id=?",
        [id],
      );
      if (category !== toText(currentCategory[0]?.["name"])) {
        if (!category) {
          await connection.execute("DELETE FROM business_categories WHERE business_id=?", [id]);
        } else {
          const [categories] = await connection.execute<RowDataPacket[]>(
            "SELECT id FROM categories WHERE name=? LIMIT 1",
            [category],
          );
          if (!categories[0]) throw new Error(`Category "${category}" does not exist.`);
          await connection.execute("DELETE FROM business_categories WHERE business_id=?", [id]);
          await connection.execute("INSERT INTO business_categories(business_id,category_id) VALUES(?,?)", [
            id,
            categories[0]["id"],
          ]);
        }
      }
      await connection.execute(
        `UPDATE businesses SET locality_id=?,canonical_name=?,normalized_name=?,address_line_1=?,address_line_2=NULL,
          primary_phone=?,phone_e164=?,website_url=?,website_domain=?,primary_email=?,status=?,
          Google_Ratings=?,Google_Review=?,Yelp_Rating=?,Yelp_Review=?,row_highlight=?,
          created_at=?,updated_at=? WHERE id=?`,
        [
          localityId,
          name,
          normalize(name),
          toText(row["address"]) || null,
          phone,
          e164,
          website,
          website ? domain(website) : null,
          toText(row["email"]) || null,
          status,
          google.rating,
          google.reviews,
          yelp.rating,
          yelp.reviews,
          highlight || null,
          createdAt,
          updatedAt,
          id,
        ],
      );
      await audit(connection, "business.grid_update", "business", String(id), { id, name });
    }
  });
}

export async function apiResponse(request: Request): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) return undefined;
  if (url.pathname === "/api/database-health") {
    const health = await databaseHealth();
    return json(health, health.ok ? 200 : 503);
  }
  if (url.pathname === "/api/health") {
    await rows("SELECT 1 ready");
    return json({ ok: true, database: "mysql", schema: process.env["MYSQL_DATABASE"] });
  }
  if (url.pathname === "/api/data-quality/summary") {
    const summary = await rows(`SELECT
      (SELECT COUNT(*) FROM business_match_candidates WHERE status='pending') duplicates,
      (SELECT COUNT(*) FROM business_match_candidates WHERE status IN ('pending','approved')) mergeQueue,
      (SELECT COUNT(*) FROM data_issues WHERE status='open') issues`);
    return json({
      duplicates: Number(summary[0]?.["duplicates"] ?? 0),
      mergeQueue: Number(summary[0]?.["mergeQueue"] ?? 0),
      issues: Number(summary[0]?.["issues"] ?? 0),
    });
  }
  if (url.pathname === "/api/data-quality/scan" && request.method === "POST")
    return json(await scanDataQuality());
  if (url.pathname === "/api/dashboard") return json(await dashboard());
  if (url.pathname === "/api/settings") {
    if (request.method === "GET")
      return json(
        Object.fromEntries(
          (
            await rows("SELECT setting_key,setting_value FROM app_settings ORDER BY setting_key")
          ).map((row) => [row["setting_key"], row["setting_value"]]),
        ),
      );
    if (request.method === "PUT") {
      const payload = (await request.json()) as Record<string, unknown>;
      const allowed = new Set([
        "timezone",
        "default_range_days",
        "freshness_days",
        "page_size",
        "business_label",
        "show_merged_by_default",
      ]);
      const entries = Object.entries(payload).filter(
        ([key, value]) => allowed.has(key) && typeof value === "string",
      );
      if (!entries.length) return json({ error: "No valid settings supplied." }, 400);
      await transaction(async (connection) => {
        const actor = await actorId(connection);
        for (const [key, value] of entries)
          await connection.execute(
            "INSERT INTO app_settings(setting_key,setting_value,updated_by_user_id) VALUES(?,?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value),updated_by_user_id=VALUES(updated_by_user_id)",
            [key, String(value), actor],
          );
        await audit(
          connection,
          "settings.update",
          "settings",
          "global",
          Object.fromEntries(entries),
        );
      });
      return json(Object.fromEntries(entries));
    }
    return json({ error: "Method not allowed" }, 405);
  }
  if (url.pathname === "/api/businesses" && request.method === "GET")
    return json(await businesses(url));
  if (url.pathname === "/api/businesses" && request.method === "POST") {
    const body = await request.json();
    try {
      const result = await applyImport({
        rows: [body],
        mapping: {
          canonicalName: "canonical_name",
          category: "category",
          country: "country",
          state: "state",
          city: "city",
          primaryPhone: "primary_phone",
          addressLine: "address_line_1",
          websiteUrl: "website_url",
          primaryEmail: "primary_email",
        },
        defaults: { source: "manual_entry" },
        fileName: "Manual business",
      });
      return "validationErrors" in result
        ? json({ error: result.validationErrors.map((item) => item.error).join("; ") }, 400)
        : json({ id: String(result.businessIds[0]) }, 201);
    } catch (error) {
      return json(
        { error: error instanceof Error ? error.message : "Could not create business." },
        400,
      );
    }
  }
  if (url.pathname === "/api/businesses/grid" && request.method === "POST") {
    try {
      const body = (await request.json()) as { rows?: Record<string, unknown>[] };
      const updates = Array.isArray(body.rows) ? body.rows : [];
      if (!updates.length) return json({ error: "No edits to save." }, 400);
      await saveBusinessGrid(updates);
      return json({ saved: updates.length });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Could not save edits." }, 400);
    }
  }
  const commentMatch = url.pathname.match(/^\/api\/businesses\/(\d+)\/comment$/);
  if (commentMatch && request.method === "PATCH") {
    const id = commentMatch[1]!;
    const body = (await request.json()) as { comment?: unknown };
    const comment = toText(body.comment);
    const existing = (await rows("SELECT id FROM businesses WHERE id=? AND status<>'merged'", [id]))[0];
    if (!existing) return json({ error: "Not found" }, 404);
    await execute("UPDATE businesses SET Comments=?, updated_at=updated_at WHERE id=?", [comment || null, id]);
    return json({ id, comment });
  }
  const businessMatch = url.pathname.match(/^\/api\/businesses\/(\d+)$/);
  if (businessMatch) {
    const id = businessMatch[1]!;
    if (request.method === "PATCH") {
      const body = (await request.json()) as Record<string, unknown>;
      const existing = (await rows("SELECT * FROM businesses WHERE id=?", [id]))[0];
      if (!existing) return json({ error: "Not found" }, 404);
      const name = toText(body["canonicalName"]) || String(existing["canonical_name"]);
      const status = toText(body["status"]) || String(existing["status"]);
      if (!["active", "inactive", "closed", "unknown", "merged"].includes(status))
        return json({ error: "Invalid field values." }, 400);
      await transaction(async (connection) => {
        await connection.execute(
          "UPDATE businesses SET locality_id=?,canonical_name=?,normalized_name=?,address_line_1=?,primary_phone=?,website_url=?,website_domain=?,primary_email=?,status=?,last_seen_at=CURRENT_TIMESTAMP(6) WHERE id=?",
          [
            Number(body["localityId"]) || existing["locality_id"],
            name,
            normalize(name),
            toText(body["addressLine"]) || existing["address_line_1"],
            toText(body["primaryPhone"]) || existing["primary_phone"],
            toText(body["websiteUrl"]) || existing["website_url"],
            domain(toText(body["websiteUrl"]) || String(existing["website_url"] ?? "")),
            toText(body["primaryEmail"]) || existing["primary_email"],
            status,
            id,
          ],
        );
        await audit(connection, "business.update", "business", id, body);
      });
    }
    const result = (await rows(`${BUSINESS_SELECT} WHERE b.id=?`, [id]))[0];
    return result ? json(await presentBusiness(result)) : json({ error: "Not found" }, 404);
  }
  const issueMatch = url.pathname.match(/^\/api\/data-quality\/issues\/(\d+)\/([a-z_]+)$/);
  if (issueMatch && request.method === "PATCH") {
    const businessId = Number(issueMatch[1]);
    const field = issueMatch[2]!;
    if (!QUALITY_FIELDS.has(field))
      return json({ error: "This field cannot be edited here." }, 400);
    const body = (await request.json()) as Record<string, unknown>;
    const rawValue = body["value"];
    let value: string | number | null = toText(rawValue) || null;
    if (field === "locality_id") {
      value = Number(rawValue);
      if (!Number.isInteger(value) || value <= 0)
        return json({ error: "A valid locality ID is required." }, 400);
      if (!(await rows("SELECT id FROM localities WHERE id=?", [value]))[0])
        return json({ error: "Locality does not exist." }, 400);
    }
    await transaction(async (connection) => {
      await connection.execute(
        `UPDATE businesses SET \`${field}\`=?,updated_at=CURRENT_TIMESTAMP(6) WHERE id=?`,
        [value, businessId],
      );
      if (field === "primary_phone" && value)
        await connection.execute(
          "UPDATE businesses SET phone_e164=CONCAT('+',REGEXP_REPLACE(primary_phone,'[^0-9]','')) WHERE id=?",
          [businessId],
        );
      if (field === "website_url" && value)
        await connection.execute("UPDATE businesses SET website_domain=? WHERE id=?", [
          domain(String(value)),
          businessId,
        ]);
      await connection.execute(
        "UPDATE data_issues SET status='resolved',resolved_at=CURRENT_TIMESTAMP(6) WHERE entity_type='business' AND entity_id=? AND issue_type=?",
        [String(businessId), `missing:${field}`],
      );
      await audit(connection, "data_issue.update", "business", String(businessId), {
        field,
        value,
      });
    });
    return json({ businessId: String(businessId), field, value, status: "resolved" });
  }
  if (url.pathname === "/api/match-candidates" && request.method === "POST") {
    const body = (await request.json()) as any;
    const a = Number(body.businessAId),
      b = Number(body.businessBId),
      score = Number(body.matchScore);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a === b || score < 0 || score > 1)
      return json({ error: "Invalid candidate." }, 400);
    const [first, second] = a < b ? [a, b] : [b, a];
    try {
      const result = await execute(
        "INSERT INTO business_match_candidates(business_a_id,business_b_id,match_score,signals_json) VALUES(?,?,?,JSON_OBJECT())",
        [first, second, score],
      );
      return json({ id: String(result.insertId), status: "pending" }, 201);
    } catch {
      return json({ error: "This candidate already exists." }, 409);
    }
  }
  const previewMatch = url.pathname.match(/^\/api\/match-candidates\/(\d+)\/preview$/);
  if (previewMatch && request.method === "GET") {
    const candidate = (
      await rows("SELECT * FROM business_match_candidates WHERE id=?", [previewMatch[1]!])
    )[0];
    if (!candidate) return json({ error: "Not found" }, 404);
    const first = await enrichedBusiness(Number(candidate["business_a_id"]));
    const second = await enrichedBusiness(Number(candidate["business_b_id"]));
    if (!first || !second) return json({ error: "Candidate businesses are missing." }, 409);
    const [survivor, duplicate] = recommendedPair(first, second);
    return json({
      candidateId: String(candidate["id"]),
      matchedBy:
        candidate["signals_json"]?.matchedBy ??
        JSON.parse(String(candidate["signals_json"] ?? "{}"))?.matchedBy,
      recommendedSurvivorId: String(survivor["id"]),
      survivor: {
        ...survivor,
        id: String(survivor["id"]),
        completeness: Number(survivor["completeness"]),
      },
      duplicate: {
        ...duplicate,
        id: String(duplicate["id"]),
        completeness: Number(duplicate["completeness"]),
      },
    });
  }
  if (url.pathname === "/api/businesses/merge" && request.method === "POST") {
    const body = (await request.json()) as Record<string, unknown>;
    const requestedSurvivor = Number(body["survivorId"]);
    const requestedDuplicate = Number(body["duplicateId"]);
    const candidateId = Number(body["candidateId"]);
    if (
      !Number.isInteger(requestedSurvivor) ||
      !Number.isInteger(requestedDuplicate) ||
      requestedSurvivor === requestedDuplicate
    )
      return json({ error: "Two distinct businesses are required." }, 400);
    const result = await transaction(async (connection) => {
      const [candidateRows] = await connection.execute<RowDataPacket[]>(
        "SELECT * FROM business_match_candidates WHERE id=? FOR UPDATE",
        [candidateId],
      );
      const candidate = candidateRows[0];
      if (!candidate || candidate["status"] !== "pending")
        throw new Error("Candidate is no longer pending.");
      const pair = new Set([
        Number(candidate["business_a_id"]),
        Number(candidate["business_b_id"]),
      ]);
      if (!pair.has(requestedSurvivor) || !pair.has(requestedDuplicate))
        throw new Error("Candidate pair does not match.");
      const first = await enrichedBusiness(requestedSurvivor, connection);
      const second = await enrichedBusiness(requestedDuplicate, connection);
      if (!first || !second || first["status"] === "merged" || second["status"] === "merged")
        throw new Error("One of these businesses is already merged.");
      const [survivor, duplicate] = recommendedPair(first, second);
      const survivorId = Number(survivor["id"]);
      const duplicateId = Number(duplicate["id"]);
      await connection.execute(
        `UPDATE businesses s JOIN businesses d ON d.id=? SET
          s.locality_id=COALESCE(s.locality_id,d.locality_id),s.address_line_1=COALESCE(NULLIF(s.address_line_1,''),d.address_line_1),
          s.address_line_2=COALESCE(NULLIF(s.address_line_2,''),d.address_line_2),s.postal_code=COALESCE(NULLIF(s.postal_code,''),d.postal_code),
          s.latitude=COALESCE(s.latitude,d.latitude),s.longitude=COALESCE(s.longitude,d.longitude),
          s.primary_phone=COALESCE(NULLIF(s.primary_phone,''),d.primary_phone),s.phone_e164=COALESCE(NULLIF(s.phone_e164,''),d.phone_e164),
          s.website_url=COALESCE(NULLIF(s.website_url,''),d.website_url),s.website_domain=COALESCE(NULLIF(s.website_domain,''),d.website_domain),
          s.primary_email=COALESCE(NULLIF(s.primary_email,''),d.primary_email),s.last_seen_at=GREATEST(s.last_seen_at,d.last_seen_at)
         WHERE s.id=?`,
        [duplicateId, survivorId],
      );
      await connection.execute("UPDATE source_listings SET business_id=? WHERE business_id=?", [
        survivorId,
        duplicateId,
      ]);
      await connection.execute(
        "INSERT IGNORE INTO business_categories(business_id,category_id,confidence,first_seen_at,last_seen_at) SELECT ?,category_id,confidence,first_seen_at,last_seen_at FROM business_categories WHERE business_id=?",
        [survivorId, duplicateId],
      );
      await connection.execute(
        "INSERT INTO business_attributes(business_id,attribute_key,attribute_value) SELECT ?,attribute_key,attribute_value FROM business_attributes WHERE business_id=? ON DUPLICATE KEY UPDATE attribute_value=COALESCE(business_attributes.attribute_value,VALUES(attribute_value))",
        [survivorId, duplicateId],
      );
      await connection.execute("DELETE FROM business_attributes WHERE business_id=?", [
        duplicateId,
      ]);
      await connection.execute(
        "UPDATE businesses SET status='merged',merged_into_business_id=?,updated_at=CURRENT_TIMESTAMP(6) WHERE id=?",
        [survivorId, duplicateId],
      );
      await connection.execute(
        "INSERT INTO business_merge_events(surviving_business_id,merged_business_id,match_score,reason,merge_method,created_by) VALUES(?,?,?,?,?,?)",
        [
          survivorId,
          duplicateId,
          candidate["match_score"],
          `Exact ${candidate["signals_json"]?.matchedBy ?? "identity"} duplicate; richer record retained`,
          "enrichment-review",
          "admin@local",
        ],
      );
      await connection.execute(
        "UPDATE business_match_candidates SET status=CASE WHEN id=? THEN 'merged' ELSE 'ignored' END,reviewed_by_user_id=?,reviewed_at=CURRENT_TIMESTAMP(6) WHERE status='pending' AND (business_a_id=? OR business_b_id=?)",
        [candidateId, await actorId(connection), duplicateId, duplicateId],
      );
      await connection.execute(
        "UPDATE data_issues SET status='resolved',resolved_at=CURRENT_TIMESTAMP(6) WHERE entity_type='business' AND entity_id=? AND status='open'",
        [String(duplicateId)],
      );
      await audit(connection, "business.merge", "business", String(duplicateId), {
        survivorId,
        candidateId,
      });
      return { survivorId: String(survivorId), duplicateId: String(duplicateId), status: "merged" };
    }).catch((error: unknown) => ({
      error: error instanceof Error ? error.message : "Merge failed.",
    }));
    return "error" in result ? json(result, 409) : json(result);
  }
  const candidateMatch = url.pathname.match(/^\/api\/match-candidates\/(\d+)$/);
  if (candidateMatch && request.method === "PATCH") {
    const body = (await request.json()) as any;
    const decision = toText(body.decision);
    if (!["approved", "rejected", "ignored"].includes(decision))
      return json({ error: "Invalid review decision." }, 400);
    const candidate = (
      await rows("SELECT * FROM business_match_candidates WHERE id=?", [candidateMatch[1]!])
    )[0];
    if (!candidate) return json({ error: "Not found" }, 404);
    await transaction(async (connection) => {
      const actor = await actorId(connection);
      if (decision === "approved") {
        await connection.execute("UPDATE source_listings SET business_id=? WHERE business_id=?", [
          candidate["business_a_id"],
          candidate["business_b_id"],
        ]);
        await connection.execute(
          "INSERT IGNORE INTO business_categories(business_id,category_id,confidence,first_seen_at,last_seen_at) SELECT ?,category_id,confidence,first_seen_at,last_seen_at FROM business_categories WHERE business_id=?",
          [candidate["business_a_id"], candidate["business_b_id"]],
        );
        await connection.execute(
          "UPDATE businesses SET status='merged',merged_into_business_id=? WHERE id=?",
          [candidate["business_a_id"], candidate["business_b_id"]],
        );
        await connection.execute(
          "INSERT INTO business_merge_events(surviving_business_id,merged_business_id,match_score,reason,merge_method,created_by) VALUES(?,?,?,?,?,?)",
          [
            candidate["business_a_id"],
            candidate["business_b_id"],
            candidate["match_score"],
            "Approved duplicate candidate",
            "manual-review",
            "admin@local",
          ],
        );
      }
      await connection.execute(
        "UPDATE business_match_candidates SET status=?,reviewed_by_user_id=?,reviewed_at=CURRENT_TIMESTAMP(6) WHERE id=?",
        [decision === "approved" ? "merged" : decision, actor, candidateMatch[1]!],
      );
      await audit(
        connection,
        decision === "approved" ? "business.merge" : "match.review",
        "business_match_candidate",
        candidateMatch[1]!,
        { decision },
      );
    });
    return json({ id: candidateMatch[1]!, status: decision === "approved" ? "merged" : decision });
  }
  if (url.pathname.startsWith("/api/imports/businesses/") && request.method === "POST") {
    const body = await request.json();
    try {
      if (url.pathname.endsWith("/preview")) {
        const { prepared, errors } = validateImport(body);
        return json({
          validRows: prepared.length - errors.length,
          rejectedRows: errors.length,
          errors,
          preview: prepared.slice(0, 5).map((row) => row.v),
        });
      }
      if (url.pathname.endsWith("/apply")) {
        const result = await applyImport(body);
        return "validationErrors" in result
          ? json(
              {
                error: "Correct validation errors before importing.",
                errors: result.validationErrors,
              },
              400,
            )
          : json(result, 201);
      }
    } catch (error) {
      if (!(error as { code?: string }).code)
        return json({ error: error instanceof Error ? error.message : "Invalid import." }, 400);
      throw error;
    }
  }
  if (url.pathname === "/api/lookups/form-options") {
    const [categories, countries, locations, sources] = await Promise.all([
      rows("SELECT name FROM categories ORDER BY name"),
      rows("SELECT name,iso2 FROM countries ORDER BY name"),
      rows(
        "SELECT c.name country,c.iso2 countryCode,COALESCE(l.state_name,l.admin1_code,'') state,l.admin1_code stateCode,l.locality_name city FROM localities l JOIN countries c ON c.id=l.country_id ORDER BY state,city",
      ),
      rows("SELECT code FROM sources ORDER BY code"),
    ]);
    return json({
      categories: categories.map((row) => row["name"]),
      countries: WORLD_COUNTRIES.map((name) => ({
        name,
        iso2:
          (countries as { name?: string; iso2?: string }[]).find(
            (row) => String(row.name ?? "").toLowerCase() === name.toLowerCase(),
          )?.iso2 ?? "",
      })),
      locations,
      sources: sources.map((row) => row["code"]),
    });
  }
  if (url.pathname === "/api/lookups/localities")
    return json(
      await rows(
        "SELECT CAST(id AS CHAR) id,locality_name name,COALESCE(state_name,'') region FROM localities ORDER BY locality_name",
      ),
    );
  if (url.pathname === "/api/categories") {
    const result = await rows(
      "SELECT CAST(c.id AS CHAR) id,c.name,c.slug,c.active,COUNT(DISTINCT bc.business_id) businessCount,COUNT(DISTINCT b.locality_id) localityCount FROM categories c LEFT JOIN business_categories bc ON bc.category_id=c.id LEFT JOIN businesses b ON b.id=bc.business_id GROUP BY c.id,c.name,c.slug,c.active ORDER BY businessCount DESC,c.name",
    );
    return json(
      result.map((row, index) => ({
        ...row,
        active: Boolean(row["active"]),
        businessCount: Number(row["businessCount"]),
        localityCount: Number(row["localityCount"]),
        color: accents[index % accents.length],
      })),
    );
  }
  const moduleMatch = url.pathname.match(/^\/api\/modules\/([a-z-]+)$/);
  if (moduleMatch) {
    const result = await moduleData(moduleMatch[1]!, url);
    return result ? json(result) : json({ error: "Not found" }, 404);
  }
  return json({ error: "Not found" }, 404);
}
