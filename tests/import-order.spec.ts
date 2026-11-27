import { test, expect } from "./fixtures";

test("reordering import columns preserves source values, mappings and custom attributes", async ({
  page,
}) => {
  await page.goto("/imports");
  await page.getByLabel("Import CSV or Excel file").setInputFiles({
    name: "order.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Name,Notes,Category,City,Country,Source\nOrder example,retain this,florist,Austin,US,order_test",
    ),
  });
  await page.getByRole("button", { name: "Move Notes earlier", exact: true }).click();
  await expect(page.locator("table thead th").first()).toHaveText("Notes");
  await expect(page.locator("table tbody td").first()).toHaveText("retain this");
  await expect(page.getByLabel("Map Name", { exact: true })).toHaveValue("canonical_name");
  await page.getByLabel("Map Notes", { exact: true }).locator("..").getByRole("checkbox").check();
  await page.getByRole("button", { name: "Preview validation" }).click();
  await expect(page.getByRole("status")).toContainText("1 valid rows; 0 need attention");
  const apply = page.waitForRequest((r) => r.url().includes("/api/imports/businesses/apply"));
  const applied = page.waitForResponse((r) => r.url().includes("/api/imports/businesses/apply"));
  await page.getByRole("button", { name: "Apply to MySQL" }).click();
  const body = (await apply).postDataJSON();
  expect(body.attributes).toContain("Notes");
  expect(body.rows[0].Name).toBe("Order example");
  expect(body.rows[0].Notes).toBe("retain this");
  expect((await (await applied).json()).rolledBack).toBe(true);
});

test("dashboard displays live totals without an invented growth percentage", async ({
  page,
  request,
}) => {
  const data = await (await request.get("/api/dashboard")).json();
  await page.goto("/");
  await expect(page.getByText("Total Businesses", { exact: true })).toBeVisible();
  for (const kpi of data.kpis) {
    const card = page.locator("main").getByText(kpi.label, { exact: true }).locator("..");
    await expect(card).toContainText(kpi.display);
  }
  await expect(page.getByText("vs last period")).toHaveCount(0);
});

test("business creation and editing persist through the UI", async ({ page, request }, info) => {
  const name = "UI verification " + info.project.name + " " + Date.now();
  await page.goto("/businesses/new");
  await page.getByLabel("Business Name", { exact: true }).fill(name);
  await page.getByLabel("Category", { exact: true }).fill("Fixture Florist");
  await page.getByLabel("Country", { exact: true }).fill("US");
  await page.getByLabel("State/County", { exact: true }).fill("TX");
  await page.getByLabel("City", { exact: true }).fill("UI Verification City");
  await page.getByLabel("Email", { exact: true }).fill("verification@example.test");
  await page.getByRole("button", { name: "Create live record" }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.locator("main")).toContainText("Fixture Florist");
  await expect(page.locator("main")).toContainText("verification@example.test");
  await page.getByRole("button", { name: "Edit record", exact: true }).click();
  await page.getByLabel("Business Name", { exact: true }).fill(name + " edited");
  await page.getByRole("button", { name: /Save/ }).click();
  await expect(page.getByRole("heading", { name: name + " edited", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: name + " edited", exact: true })).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").pop();
  const saved = await (await request.get("/api/businesses/" + id)).json();
  expect(saved.name).toBe(name + " edited");
  expect(saved.categoryNames).toContain("Fixture Florist");
});
