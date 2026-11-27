process.loadEnvFile(".env");
import mysql from "mysql2/promise";
import fs from "fs";

const c = await mysql.createConnection({
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  dateStrings: true,
  decimalNumbers: true,
});
fs.mkdirSync("data-export", { recursive: true });

const q = async (sql, v = []) => (await c.query(sql, v))[0];

// ---- per-sheet/run coverage -------------------------------------------
const runs = await q(`SELECT sr.id, l.locality_name city, sr.status, sr.records_found found,
    sr.records_inserted inserted, sr.records_matched matched, sr.records_failed failed
  FROM scrape_runs sr JOIN scrape_targets st ON st.id=sr.scrape_target_id
  JOIN localities l ON l.id=st.locality_id ORDER BY sr.id`);
console.log("== SCRAPE RUNS (file coverage) ==");
let totalFound = 0;
for (const r of runs) {
  totalFound += Number(r.found);
  console.log(
    `  #${String(r.id).padStart(2)} ${String(r.city).padEnd(20)} found=${r.found} inserted=${r.inserted} matched=${r.matched} failed=${r.failed} [${r.status}]`,
  );
}
console.log(`  TOTAL records in files: ${totalFound}`);

// ---- table counts + key KPIs ------------------------------------------
const tables = [
  "countries",
  "localities",
  "categories",
  "sources",
  "businesses",
  "business_categories",
  "source_listings",
  "scrape_targets",
  "scrape_runs",
  "raw_scrape_records",
  "business_merge_events",
];
console.log("\n== CANONICAL TABLE COUNTS ==");
for (const t of tables) {
  const [[{ n }]] = await c.query(`SELECT COUNT(*) n FROM \`${t}\``);
  console.log(`  ${t.padEnd(22)} ${String(n).padStart(6)}`);
}
const [[agg]] = await c.query(`SELECT
  COUNT(DISTINCT locality_id) cities_with_businesses,
  (SELECT COUNT(DISTINCT category_id) FROM business_categories) cats_in_use,
  COUNT(DISTINCT primary_email) emails, COUNT(primary_phone) phones,
  COUNT(website_url) websites, COUNT(*) total FROM businesses`);
console.log("\n== BUSINESS COLUMN COVERAGE ==", JSON.stringify(agg));

// ---- full CSV exports ---------------------------------------------------
const exportTable = async (table) => {
  const [rows] = await c.query(`SELECT * FROM \`${table}\``);
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const esc = (v) => {
    if (v === null || v === undefined) return "";
    if (typeof v === "object") v = JSON.stringify(v);
    v = String(v);
    return /[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
  };
  const csv = [cols.join(","), ...rows.map((r) => cols.map((col) => esc(r[col])).join(","))].join(
    "\r\n",
  );
  fs.writeFileSync(`data-export/${table}.csv`, "\ufeff" + csv, "utf8");
  return rows.length;
};

console.log("\n== EXPORTING FULL DATA TO data-export/*.csv ==");
for (const t of tables) console.log(`  ${t}.csv  ${await exportTable(t)} rows`);
// extra dashboard tables too
for (const t of [
  "dashboard_users",
  "activity_logs",
  "app_settings",
  "data_issues",
  "business_match_candidates",
  "business_attributes",
  "data_imports",
]) {
  try {
    console.log(`  ${t}.csv  ${await exportTable(t)} rows`);
  } catch (e) {
    console.log(`  ${t}.csv  skip (${e.code})`);
  }
}

// ---- integrity checks ----------------------------------------------------
console.log("\n== INTEGRITY CHECKS ==");
const checks = {
  orphanBusinesses:
    "SELECT COUNT(*) n FROM businesses b LEFT JOIN localities l ON l.id=b.locality_id WHERE b.locality_id IS NOT NULL AND l.id IS NULL",
  orphanListings:
    "SELECT COUNT(*) n FROM source_listings sl LEFT JOIN sources s ON s.id=sl.source_id WHERE s.id IS NULL",
  orphanRaw:
    "SELECT COUNT(*) n FROM raw_scrape_records r LEFT JOIN scrape_runs sr ON sr.id=r.scrape_run_id WHERE sr.id IS NULL",
  dupSourceKeys:
    "SELECT COUNT(*) n FROM (SELECT source_id,source_record_key FROM source_listings GROUP BY source_id,source_record_key HAVING COUNT(*)>1) x",
  invalidRawJson: "SELECT COUNT(*) n FROM raw_scrape_records WHERE JSON_VALID(raw_payload)=0",
  blankLocalityType: "SELECT COUNT(*) n FROM localities WHERE locality_type=''",
  dupPrimaryPhone:
    "SELECT COUNT(*) n FROM (SELECT primary_phone FROM businesses WHERE primary_phone IS NOT NULL AND primary_phone<>'' GROUP BY primary_phone HAVING COUNT(*)>1) x",
  zeroYearDates: "SELECT COUNT(*) n FROM businesses WHERE YEAR(created_at)=0 OR YEAR(updated_at)=0",
};
let ok = true;
for (const [name, sql] of Object.entries(checks)) {
  const [[{ n }]] = await c.query(sql);
  console.log(`  ${name.padEnd(20)} ${n} ${n === 0 ? "OK" : "!!! FAIL"}`);
  if (n !== 0) ok = false;
}
console.log(ok ? "\nALL INTEGRITY CHECKS PASSED" : "\nSOME CHECKS FAILED");

// ---- sample rows for the terminal ---------------------------------------
const [businesses] = await c.query(`SELECT b.id, b.canonical_name name, l.locality_name city,
  b.address_line_1 addr, b.primary_phone phone, b.website_domain domain, b.status
  FROM businesses b LEFT JOIN localities l ON l.id=b.locality_id
  ORDER BY b.id LIMIT 60`);
console.log("\n== SAMPLE BUSINESSES (60 of 2009 — full list in data-export/businesses.csv) ==");
for (const b of businesses)
  console.log(
    `  #${b.id} ${(b.name || "").slice(0, 38).padEnd(38)} | ${(b.city || "").slice(0, 16).padEnd(16)} | ${(b.phone || "—").padEnd(15)} | ${(b.domain || "—").slice(0, 24)}`,
  );
await c.end();
console.log("\nDone.");
