import { chromium } from "@playwright/test";

const BASE = "http://127.0.0.1:3000";

const browser = await chromium.launch();
const page = await browser.newPage();

const failures = [];
const apiResponses = [];
page.on("response", (response) => {
  if (response.url().includes("/api/modules/"))
    apiResponses.push({ url: response.url(), status: response.status() });
});
page.on("pageerror", (error) => failures.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") failures.push(`console.error: ${message.text()}`);
});

// 1. Open the dashboard home first
await page.goto(BASE + "/", { waitUntil: "networkidle" });
const homeTitle = await page.title();
console.log("HOME_TITLE:", homeTitle);

// 2. Navigate to the businesses grid
await page.goto(BASE + "/businesses", { waitUntil: "networkidle" });

// 3. Wait for the grid to render data rows
const grid = page.locator("table");
await grid.waitFor({ state: "visible", timeout: 15000 });
const rows = page.locator("table tbody tr");
await rows.first().waitFor({ state: "visible", timeout: 15000 });
const rowCount = await rows.count();
console.log("GRID_ROWS_RENDERED:", rowCount);

// 4. Capture first-row cell text (should be live MySQL data, e.g. "Petal Palace")
const firstRowCells = await rows.first().locator("td").allInnerTexts();
console.log("FIRST_ROW:", JSON.stringify(firstRowCells.slice(0, 8)));

// 5. Check a known MySQL business name is visible in the grid
const known = page.getByText("Petal Palace", { exact: true });
const knownVisible = await known
  .first()
  .isVisible()
  .catch(() => false);
console.log("KNOWN_MYSQL_BUSINESS_VISIBLE:", knownVisible);

// 6. Check total count text if shown
const bodyText = await page.locator("body").innerText();
const totalMatch = bodyText.match(/(\d[\d,]*)\s*(?:total|records|rows|of)/i);
console.log("TOTAL_TEXT_HINT:", totalMatch ? totalMatch[0] : "not found");

// 7. API responses observed from the page
console.log("API_RESPONSES:", JSON.stringify(apiResponses, null, 2));

// 8. Search interaction: type a query and confirm the grid refetches
await page.locator('input[placeholder*="earch" i], input[type="search"]').first().fill("Petal");
await page.waitForTimeout(1500);
const searchRowCount = await page.locator("table tbody tr").count();
console.log("ROWS_AFTER_SEARCH:", searchRowCount);

await page.screenshot({ path: "test-results/businesses-grid.png", fullPage: false });

const apiOk = apiResponses.length > 0 && apiResponses.every((r) => r.status === 200);
if (rowCount === 0) failures.push("Grid rendered 0 rows");
if (!knownVisible) failures.push("Known MySQL business 'Petal Palace' not visible in grid");
if (!apiOk) failures.push(`Module API calls failed or absent: ${JSON.stringify(apiResponses)}`);

console.log(failures.length ? "VERDICT: FAIL" : "VERDICT: PASS");
if (failures.length) {
  console.log("FAILURES:", JSON.stringify(failures, null, 2));
  process.exitCode = 1;
}

await browser.close();
