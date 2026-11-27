import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";

const BASE = "http://127.0.0.1:3000";
const browser = await chromium.launch();
const page = await browser.newPage();
const failures = [];
page.on("pageerror", (e) => failures.push(`pageerror: ${e.message}`));

await page.goto(BASE + "/imports");
await page.getByLabel("Import CSV or Excel file").setInputFiles({
  name: "Rem30.xlsx",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  buffer: readFileSync("Rem30.xlsx"),
});
await page.waitForTimeout(5000);
console.log(
  "STATUS_AFTER_UPLOAD:",
  await page
    .getByRole("status")
    .textContent()
    .catch(() => "(no status)"),
);

const sheetSelect = page.getByLabel("Sheet");
console.log("SHEET_SELECTOR_VISIBLE:", (await sheetSelect.count()) > 0);
if ((await sheetSelect.count()) > 0) {
  const options = sheetSelect.locator("option");
  const count = await options.count();
  console.log("SHEET_OPTIONS:", count);
  const labels = [];
  for (let i = 0; i < Math.min(count, 6); i++) labels.push(await options.nth(i).textContent());
  console.log("FIRST_OPTIONS:", JSON.stringify(labels));
  if (count !== 30) failures.push(`Expected 30 sheets, got ${count}`);

  // Switch to the "Albuquerque" sheet (a clean 15-column one)
  await sheetSelect.selectOption({ label: /Albuquerque/ });
  await page.waitForTimeout(1500);
  console.log("ALBUQUERQUE Map Name =", await page.getByLabel("Map Name").inputValue());
  console.log("ALBUQUERQUE Map Phone =", await page.getByLabel("Map Phone").inputValue());

  await page.getByRole("button", { name: "Preview validation" }).click();
  await page.waitForTimeout(1500);
  console.log("PREVIEW:", await page.getByRole("status").textContent());
} else {
  failures.push("Sheet selector did not render for a 30-sheet workbook");
}

await page.screenshot({ path: "test-results/imports-rem30.png" });
console.log(failures.length ? "VERDICT: FAIL" : "VERDICT: PASS");
if (failures.length) console.log(JSON.stringify(failures, null, 2));
await browser.close();
process.exit(failures.length ? 1 : 0);
