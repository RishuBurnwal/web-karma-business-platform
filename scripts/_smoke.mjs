const base = "http://127.0.0.1:3000";
async function probe(path, label) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(base + path, { signal: ctrl.signal });
    const text = await res.text();
    console.log(label, res.status, text.slice(0, 400));
  } catch (e) {
    console.log(label, "FAIL", String(e));
  } finally {
    clearTimeout(t);
  }
}
await probe("/api/health", "HEALTH");
await probe("/api/modules/businesses?pageSize=2", "BUSINESSES");
await probe("/api/modules/categories?pageSize=2", "CATEGORIES");
await probe("/api/modules/localities?pageSize=2", "LOCALITIES");
await probe("/api/modules/localities?q=Austin", "LOCALITIES-AUSTIN");
await probe("/api/dashboard", "DASHBOARD");
