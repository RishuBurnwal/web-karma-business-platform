import { test, expect } from "@playwright/test";

const live = {
  username: process.env["LIVE_TEST_USERNAME"],
  password: process.env["LIVE_TEST_PASSWORD"],
  host: process.env["LIVE_TEST_DB_HOST"],
  schema: process.env["LIVE_TEST_DB_SCHEMA"],
};

test.skip(
  !live.username || !live.password || !live.host || !live.schema,
  "Set LIVE_TEST_USERNAME, LIVE_TEST_PASSWORD, LIVE_TEST_DB_HOST and LIVE_TEST_DB_SCHEMA to run live tests.",
);

test("live MySQL health and business data actually load", async ({ page }) => {
  await page.goto("/admin/database-health");
  await page.getByLabel("Username").fill(live.username!);
  await page.getByLabel("Password", { exact: true }).fill(live.password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByTestId("sql-health")).toBeVisible();
  const response = await page.request.get("/api/database-health");
  const health = await response.json();
  await page.screenshot({ path: "test-results/live-health.png", fullPage: true });
  expect(health.ok, `Live MySQL failed: ${health.code ?? health.error}`).toBe(true);
  expect(health.host).toBe(live.host);
  expect(health.schema).toBe(live.schema);
  await page.goto("/businesses");
  await expect(page.getByTestId("live-data-table")).toBeVisible();
  const businesses = await page.request.get("/api/modules/businesses?page=0&pageSize=25");
  expect(businesses.ok()).toBe(true);
  expect((await businesses.json()).total).toBe(Number(health.counts.businesses));
  await page.screenshot({ path: "test-results/live-businesses.png", fullPage: true });
});
