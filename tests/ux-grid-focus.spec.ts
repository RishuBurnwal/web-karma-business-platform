import { expect, test } from "./fixtures";

test("global search keeps keyboard focus in the box while results update live", async ({
  page,
}) => {
  await page.goto("/localities");
  const table = page.getByTestId("live-data-table");
  await expect(table).toBeVisible();
  const search = page.getByLabel("Search table");
  await search.click();
  await search.pressSequentially("Austin", { delay: 60 });
  await expect(search).toBeFocused();
  await expect(table.locator("tbody tr").first()).toContainText(/Austin/i);
  await expect(search).toBeFocused();
  const countText = await page.getByText(/Showing \d+–\d+ of [\d,]+ records/).textContent();
  expect(countText).toContain("records");
});

test("column filter keeps focus in the filter input while rows narrow", async ({
  page,
  request,
}) => {
  const expected = (
    await (
      await request.get(
        "/api/modules/localities?filters=" + encodeURIComponent(JSON.stringify({ city: "Austin" })),
      )
    ).json()
  ).total;
  await page.goto("/localities");
  const table = page.getByTestId("live-data-table");
  await expect(table).toBeVisible();
  // The localities grid exposes every canonical column; the locality_name
  // filter is the one that narrows the dataset to the two Austin rows.
  const filter = page.getByLabel("Filter City");
  await filter.click();
  await filter.pressSequentially("Austin", { delay: 60 });
  await expect(filter).toBeFocused();
  // Match the database count after prior import tests; wait for the
  // filter to actually narrow the live result set before asserting content.
  await expect(
    page.getByText(`Showing 1–${Math.min(expected, 25)} of ${expected.toLocaleString()} records`),
  ).toBeVisible();
  await expect(filter).toBeFocused();
  const rows = table.locator("tbody tr");
  expect(await rows.count()).toBe(expected);
  await expect(rows.nth(0)).toContainText(/Austin/i);
  await expect(rows.nth(1)).toContainText(/Austin/i);
  await filter.fill("");
  await expect(filter).toBeFocused();
  await expect(table.locator("tbody tr").first()).toBeVisible();
});

test("data-quality duplicate review opens a live preview dialog and closes cleanly", async ({
  page,
}) => {
  await page.goto("/match-review");
  const table = page.getByTestId("live-data-table");
  await expect(table).toBeVisible();
  await expect(table.locator("tbody tr").first()).toBeVisible();
  const review = table.getByRole("button", { name: "Review & merge" }).first();
  await review.click();
  const dialog = page.getByRole("dialog", { name: "Duplicate merge preview" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Recommended survivor/)).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
});

test("data-quality issue editor keeps focus while typing a replacement value", async ({ page }) => {
  await page.goto("/data-issues");
  const table = page.getByTestId("live-data-table");
  await expect(table).toBeVisible();
  const updateButton = table.getByRole("button", { name: "Update missing cell" }).first();
  await updateButton.click();
  const input = page.getByRole("textbox", { name: /Value for/ }).first();
  await expect(input).toBeFocused();
  await input.pressSequentially("Test focus", { delay: 50 });
  await expect(input).toBeFocused();
  await input.fill("");
  await table.getByRole("button", { name: "Cancel" }).first().click();
});

test("analytics sidebar pages each show a live table", async ({ page }) => {
  for (const route of ["/analytics/performance", "/analytics/trends", "/analytics/coverage"]) {
    await page.goto(route);
    const table = page.getByTestId("live-data-table");
    await expect(table).toBeVisible();
    await expect(table.locator("tbody tr").first()).toBeVisible();
    await expect(page.getByText(/Unable to load/)).toHaveCount(0);
  }
});
