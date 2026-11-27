import { expect, test } from "./fixtures";

const routes = [
  "/localities",
  "/sources",
  "/source-listings",
  "/imports",
  "/scrape-targets",
  "/scrape-runs",
  "/raw-records",
  "/match-review",
  "/merge-history",
  "/data-issues",
  "/analytics/performance",
  "/analytics/trends",
  "/analytics/coverage",
  "/admin/users",
  "/admin/activity-logs",
  "/admin/settings",
];

for (const route of routes) {
  test(`${route} is a live, non-404 sidebar route`, async ({ page }) => {
    const failures: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") failures.push(message.text());
    });
    page.on("response", (response) => {
      if (response.status() >= 500) failures.push(`${response.status()} ${response.url()}`);
    });
    const response = await page.goto(route);
    expect(response?.status(), `${route} must not be a 404`).not.toBe(404);
    await expect(page.locator("main")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(/Unable to load|Could not load/)).toHaveCount(0);
    expect(failures, `${route} emitted browser or HTTP failures`).toEqual([]);
  });
}
