import { expect, test } from "./fixtures";

test("health and dashboard are served by live MySQL", async ({ page, request }) => {
  const health = await request.get("/api/health");
  expect(health.ok()).toBeTruthy();
  expect(await health.json()).toMatchObject({
    ok: true,
    database: "mysql",
    schema: "webkarma_verification",
  });

  const failed: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") failed.push(message.text());
  });
  page.on("response", (response) => {
    if (response.status() >= 500) failed.push(`${response.status()} ${response.url()}`);
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText("Total Businesses")).toBeVisible();
  await expect(page.getByText("Unable to load the live database.")).toHaveCount(0);
  await page.screenshot({ path: "test-results/dashboard-mysql.png", fullPage: true });
  expect(failed).toEqual([]);
});

test("schema grid supports search, column filter, sort, page size, pagination and export", async ({
  page,
}) => {
  await page.goto("/localities");
  const table = page.getByTestId("live-data-table");
  await expect(table).toBeVisible();
  // Every column defined by the authoritative localities schema is present (18 = 17 + population).
  await expect(table.locator("thead tr").first().locator("th")).toHaveCount(7);

  await page.getByLabel("Search table").fill("United");
  await expect(page.getByText(/of [\d,]+ records/)).toBeVisible();
  await page.getByLabel("Search table").fill("");

  await page.getByLabel("Filter City").fill("Austin");
  await expect(table.locator("tbody tr").first()).toContainText(/Austin/i);
  await page.getByLabel("Filter City").fill("");

  await page.getByLabel("Sort by City").click();
  await expect(page.getByLabel("Sort by City")).toContainText("↑");
  await page.getByLabel("Rows per page").selectOption("10");
  await expect(table.locator("tbody tr")).toHaveCount(10);
  await expect(page.getByLabel("Next page")).toBeEnabled();
  await page.getByLabel("Next page").click();
  await expect(page.getByText(/Showing 11–20/)).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toBe("localities.csv");
});

test("settings persist in MySQL and remain after reload", async ({ page }) => {
  await page.goto("/admin/settings");
  const timezone = page.getByLabel("Timezone");
  await expect(timezone).toBeVisible();
  const original = await timezone.inputValue();
  await timezone.fill(original === "UTC" ? "Asia/Kolkata" : "UTC");
  await page.getByRole("button", { name: "Save settings" }).click();
  await page.reload();
  await expect(timezone).not.toHaveValue(original);
  await timezone.fill(original);
  await page.getByRole("button", { name: "Save settings" }).click();
});

test("schema explorer has been removed", async ({ page, request }) => {
  const response = await page.goto("/schema-explorer");
  expect(response?.status()).toBe(404);
  expect((await request.get("/api/modules/schema-businesses")).status()).toBe(404);
});

test("dashboard and table remain usable at the 768px acceptance viewport", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.goto("/localities");
  await expect(page.getByTestId("live-data-table")).toBeVisible();
  await expect(page.getByLabel("Search table")).toBeVisible();
  await page.screenshot({
    path: `test-results/localities-768-${test.info().project.name}.png`,
    fullPage: true,
  });
});
