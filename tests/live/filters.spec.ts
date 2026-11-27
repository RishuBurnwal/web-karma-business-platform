import { test, expect } from "@playwright/test";

const live = {
  username: process.env["LIVE_TEST_USERNAME"],
  password: process.env["LIVE_TEST_PASSWORD"],
};

test.skip(
  !live.username || !live.password,
  "Set LIVE_TEST_USERNAME and LIVE_TEST_PASSWORD to run live tests.",
);

test("source and scraping screens filter joined live dimensions", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/source-listings");
  await page.getByLabel("Username").fill(live.username!);
  await page.getByLabel("Password", { exact: true }).fill(live.password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByTestId("live-data-table")).toBeVisible();
  for (const module of ["source-listings", "scrape-targets", "scrape-runs", "raw-records"]) {
    await page.goto(`/${module}`);
    await expect(page.getByTestId("live-data-table")).toBeVisible();
    for (const label of ["Source", "Category", "Country", "State", "City"]) {
      await expect(page.getByLabel(`Filter ${label}`, { exact: true })).toHaveJSProperty(
        "tagName",
        "SELECT",
      );
    }
    const state = await page
      .getByLabel("Filter State", { exact: true })
      .locator("option")
      .nth(1)
      .getAttribute("value");
    expect(state).toBeTruthy();
    const response = page.waitForResponse(
      (r) =>
        r.url().includes(`/api/modules/${module}?`) &&
        JSON.parse(new URL(r.url()).searchParams.get("filters") ?? "{}").state === state,
    );
    await page.getByLabel("Filter State", { exact: true }).selectOption(state!);
    const data = await (await response).json();
    expect(data.total).toBeGreaterThan(0);
    expect(data.rows.every((row: { state: string }) => row.state === state)).toBe(true);
    const exported = page.waitForResponse(
      (r) => r.url().includes(`/api/modules/${module}?`) && r.url().includes("export=1"),
    );
    await page.getByRole("button", { name: "Export CSV" }).click();
    const csvData = await (await exported).json();
    expect(csvData.rows).toHaveLength(data.total);
    expect(csvData.rows.every((row: { state: string }) => row.state === state)).toBe(true);
    await page.screenshot({ path: `test-results/${module}-filtered.png`, fullPage: true });
  }
});

test("live dropdown filters, date bounds, reset and CSV export", async ({ page }) => {
  await page.goto("/businesses");
  await page.getByLabel("Username").fill(live.username!);
  await page.getByLabel("Password", { exact: true }).fill(live.password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByTestId("live-data-table")).toBeVisible();
  for (const label of ["Category", "Country", "State", "City", "Status"]) {
    await expect(page.getByLabel(`Filter ${label}`, { exact: true })).toHaveJSProperty(
      "tagName",
      "SELECT",
    );
  }
  const filtered = page.waitForResponse(
    (response) =>
      response.url().includes("/api/modules/businesses?") &&
      JSON.parse(new URL(response.url()).searchParams.get("filters") ?? "{}").status === "active",
  );
  await page.getByLabel("Filter Status", { exact: true }).selectOption("active");
  const result = await (await filtered).json();
  expect(result.total).toBeGreaterThan(0);
  expect(result.rows.every((row: { status: string }) => row.status === "active")).toBe(true);
  const exported = page.waitForResponse((response) => response.url().includes("export=1"));
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toBe("businesses.csv");
  const data = await (await exported).json();
  expect(data.total).toBe(result.total);
  expect(data.rows).toHaveLength(result.total);
  expect(data.rows.every((row: { status: string }) => row.status === "active")).toBe(true);
  // Future bounds must exclude today's records, proving dates reach SQL.
  const future = await page.request.get("/api/modules/businesses?from=2999-01-01&to=2999-01-02");
  expect(future.ok()).toBe(true);
  expect((await future.json()).total).toBe(0);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByLabel("Filter Status", { exact: true })).toHaveValue("");
});
