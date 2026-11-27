import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";

const BASE = "http://127.0.0.1:3000";
const browser = await chromium.launch();
const page = await browser.newPage();

const failures = [];
page.on("pageerror", (e) => failures.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") failures.push(`console.error: ${m.text()}`);
});

await page.goto(BASE + "/imports");
await page.getByLabel("Import CSV or Excel file").setInputFiles({
  name: "Austin.xlsx",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  buffer: readFileSync("Austin.xlsx"),
});
await page.waitForTimeout(2500);

// Sheet selector should NOT appear (single-sheet file)
const sheetSelect = page.getByLabel("Sheet");
const hasSheetSelect = (await sheetSelect.count()) > 0;
console.log("SHEET_SELECTOR_VISIBLE (should be false):", hasSheetSelect);

// Auto-mapping applied to the scraped headers
console.log("Map Name      =", await page.getByLabel("Map Name").inputValue());
console.log("Map Phone     =", await page.getByLabel("Map Phone").inputValue());
console.log("Map Website   =", await page.getByLabel("Map Website").inputValue());
console.log("Map Emails    =", await page.getByLabel("Map Emails").inputValue());
console.log("Map Address   =", await page.getByLabel("Map Address").inputValue());

await page.getByRole("button", { name: "Preview validation" }).click();
await page.waitForTimeout(1500);
const previewText = await page.getByRole("status").textContent();
console.log("PREVIEW:", previewText);

await page.getByRole("button", { name: "Apply to MySQL" }).click();
await page.waitForTimeout(4000);
const applyText = await page.getByRole("status").textContent();
console.log("APPLY:", applyText);

await page.screenshot({ path: "test-results/imports-austin.png" });

const status = await page.getByRole("status").textContent();
if (!/Import complete: \d+ inserted, \d+ updated, \d+ rejected/.test(status ?? ""))
  failures.push(`Unexpected apply result: ${status}`);
if (previewText?.includes("valid rows") !== true)
  failures.push(`Preview did not report valid rows: ${previewText}`);

console.log(failures.length ? "VERDICT: FAIL" : "VERDICT: PASS");
if (failures.length) console.log(JSON.stringify(failures, null, 2));
await browser.close();
process.exit(failures.length ? 1 : 0);
