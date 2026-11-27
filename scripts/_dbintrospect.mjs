process.loadEnvFile(".env");
import mysql from "mysql2/promise";

const c = await mysql.createConnection({
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  dateStrings: true,
});

const [cols] = await c.query(
  `SELECT TABLE_NAME t, COLUMN_NAME c FROM INFORMATION_SCHEMA.COLUMNS
   WHERE TABLE_SCHEMA=DATABASE() ORDER BY t, ORDINAL_POSITION`,
);
const byTable = {};
for (const r of cols) (byTable[r.t] ??= []).push(r.c);

const focus = [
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
  "dashboard_users",
  "activity_logs",
  "app_settings",
  "data_issues",
  "business_match_candidates",
  "business_attributes",
  "data_imports",
];
for (const t of focus) {
  console.log(`${t} (${(byTable[t] || []).length}): ${(byTable[t] || []).join(",")}`);
}

// indexes on businesses
const [idx] = await c.query(`SHOW INDEX FROM businesses`);
const uniq = new Set();
for (const r of idx) if (r.Non_unique === 0) uniq.add(r.Key_name);
console.log("businesses UNIQUE indexes:", [...uniq].join(", "));

// column counts
const counts = {};
for (const t of focus) {
  try {
    const [[r]] = await c.query(`SELECT COUNT(*) n FROM \`${t}\``);
    counts[t] = Number(r.n);
  } catch {
    counts[t] = "ERR";
  }
}
console.log("counts:", JSON.stringify(counts));

// data sample
const [[l]] = await c.query("SELECT id, locality_name, admin1_code FROM localities LIMIT 8");
console.log("localities sample:", JSON.stringify(l));
const [[s]] = await c.query("SELECT * FROM sources");
console.log("sources sample:", JSON.stringify(s));
const [[c2]] = await c.query("SELECT id,name,slug FROM categories LIMIT 20");
console.log("categories sample:", JSON.stringify(c2));
const [[runs]] = await c.query(
  "SELECT id, scrape_target_id, status, records_found, records_inserted FROM scrape_runs ORDER BY id LIMIT 5",
);
console.log("scrape_runs sample:", JSON.stringify(runs));
const [[tg]] = await c.query(
  "SELECT id, source_id, category_id, locality_id, query_text FROM scrape_targets LIMIT 5",
);
console.log("scrape_targets sample:", JSON.stringify(tg));

// phone duplication risk
const [[ph]] = await c.query(
  "SELECT COUNT(*) n FROM (SELECT primary_phone FROM businesses WHERE primary_phone IS NOT NULL GROUP BY primary_phone HAVING COUNT(*)>1) x",
);
console.log("businesses sharing same primary_phone:", ph.n);

await c.end();
