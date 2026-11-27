process.loadEnvFile(".env");
const base = "http://127.0.0.1:3000";
async function get(p, label) {
  const r = await fetch(base + p);
  const text = await r.text();
  console.log(`\n=== ${label} [${p}] HTTP ${r.status} ===`);
  try {
    const j = JSON.parse(text);
    console.log(JSON.stringify(j).slice(0, 3000));
    return j;
  } catch {
    console.log(text.slice(0, 3000));
    return null;
  }
}
await get("/api/health", "HEALTH");
await get("/api/dashboard", "DASHBOARD");
await get("/api/businesses?limit=3", "BUSINESSES(3)");
await get("/api/modules/businesses?pageSize=2", "SCHEMA BUSINESSES (2 rows, live columns)");
await get("/api/modules/localities?q=Austin&pageSize=5", "LOCALITIES search q=Austin");
await get("/api/categories", "CATEGORIES");
await get(
  "/api/modules/schema-source-listings?pageSize=1",
  "SOURCE LISTINGS (1 row incl raw JSON)",
);
