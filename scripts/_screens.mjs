import { chromium } from "@playwright/test";
import fs from "fs";
fs.mkdirSync("test-results/screenshots", { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const base = "http://127.0.0.1:3000";
const shots = [
  ["/", "dashboard"],
  ["/businesses", "businesses"],
  ["/localities", "localities"],
  ["/schema-explorer", "schema-explorer"],
];
for (const [route, name] of shots) {
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(base + route, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `test-results/screenshots/${name}.png`, fullPage: false });
  console.log(
    `${name}: ${route} -> ${errors.length ? "CONSOLE ERRORS: " + errors.join(" | ") : "clean"}`,
  );
}
await page.goto(base + "/businesses", { waitUntil: "networkidle" });
const table = await page.getByTestId("live-data-table").count();
console.log("businesses table present:", table > 0);
await browser.close();
