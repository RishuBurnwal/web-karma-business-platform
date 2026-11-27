import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";
import AxeBuilder from "@axe-core/playwright";

async function db() {
  return mysql.createConnection({
    host: process.env["MYSQL_HOST"],
    port: Number(process.env["MYSQL_PORT"]),
    user: process.env["MYSQL_USER"],
    password: process.env["MYSQL_PASSWORD"],
    database: process.env["MYSQL_DATABASE"],
  });
}

test("Excel folder: all 38 columns, remapping, actual SQL writes and rollback preserve the database", async ({
  page,
}) => {
  test.setTimeout(180000);
  const c = await db();
  const [before] = await c.query("SELECT COUNT(*) n FROM businesses");
  await page.goto("/imports");
  await page
    .getByLabel("Import CSV or Excel file")
    .setInputFiles("Excel files/Premium Master Leads.xlsx");
  await expect(page.getByRole("status")).toContainText("979 rows loaded locally");
  await expect(page.getByLabel("Map business_name", { exact: true })).toHaveValue("canonical_name");
  await expect(page.locator('select[aria-label^="Map "]')).toHaveCount(38);
  await expect(page.getByLabel("Map phone 2", { exact: true })).toHaveValue("alt_phone");
  await page.getByLabel("Map email", { exact: true }).selectOption("");
  await page.getByLabel("Map email", { exact: true }).selectOption("primary_email");
  await page.getByRole("button", { name: "Preview validation" }).click();
  await expect(page.getByRole("status")).toContainText("979 valid rows; 0 need attention");
  const applied = page.waitForResponse((r) => r.url().includes("/api/imports/businesses/apply"));
  await page.getByRole("button", { name: "Apply to MySQL" }).click();
  const response = await applied;
  expect(response.status()).toBe(201);
  const result = await response.json();
  expect(result.rolledBack).toBe(true);
  expect(result.verifiedRows).toBeGreaterThan(900);
  expect(result.rejected).toBe(0);
  const [after] = await c.query("SELECT COUNT(*) n FROM businesses");
  expect(after).toEqual(before);
  await c.end();
});

test("formatted workbook selects All Leads, finds row 4 headers and exposes all 17 columns", async ({
  page,
}) => {
  await page.goto("/imports");
  await page
    .getByLabel("Import CSV or Excel file")
    .setInputFiles("Excel files/Master_City_Wise_Leads_Professional.xlsx");
  await expect(page.getByRole("status")).toContainText("439 rows loaded locally");
  await expect(page.getByLabel("Header row")).toHaveValue("4");
  await expect(page.getByLabel("Map Organization Name")).toHaveValue("canonical_name");
  await expect(page.locator('select[aria-label^="Map "]')).toHaveCount(17);
  await page.getByLabel("Default country").fill("India");
  await page.getByLabel("Default source").fill("city_leads");
  await page.getByRole("button", { name: "Preview validation" }).click();
  await expect(page.getByRole("status")).toContainText("438 valid rows; 1 need attention");
  await expect(page.getByRole("status")).toContainText("Row 294: rating is invalid");
  // The supplied workbook has an address in the rating cell of row 294.
  // Keep that source column intact without writing it into a numeric SQL field.
  await page.getByLabel("Map Google Rating", { exact: true }).selectOption("");
  await page.getByRole("button", { name: "Preview validation" }).click();
  await expect(page.getByRole("status")).toContainText("439 valid rows; 0 need attention");
  await page.getByLabel("Sheet", { exact: true }).selectOption({ label: "Dehradun" });
  await expect(page.getByRole("status")).toContainText("138 rows loaded locally");
});

test("blank and duplicate headers retain column positions, duplicate mapping is rejected", async ({
  page,
}) => {
  await page.goto("/imports");
  await page.getByLabel("Import CSV or Excel file").setInputFiles({
    name: "positions.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Name,,Phone,Phone,Category,Country,City,Source\nPosition Test,keep me,+12125550198,alternate,Florist,US,Austin,test\n",
    ),
  });
  await expect(page.getByLabel("Map Column 2")).toBeVisible();
  await expect(page.getByLabel("Map Phone (2)", { exact: true })).toBeVisible();
  await expect(page.locator("table tbody")).toContainText("keep me");
  await page.getByLabel("Map Phone (2)", { exact: true }).selectOption("primary_phone");
  await page.getByRole("button", { name: "Preview validation" }).click();
  await expect(page.getByRole("status")).toContainText("Map each destination only once");
});

test("category is required and apply rejects invalid rows without writing", async ({ request }) => {
  const body = {
    mapping: { Name: "canonical_name" },
    rows: [{ Name: "Invalid test" }],
    defaults: { country: "US", city: "Austin", source: "test" },
  };
  const preview = await request.post("/api/imports/businesses/preview", { data: body });
  expect((await preview.json()).rejectedRows).toBe(1);
  expect((await request.post("/api/imports/businesses/apply", { data: body })).status()).toBe(400);
});

test("business/category/location columns, empty results and filtered/unfiltered downloads", async ({
  page,
  request,
}) => {
  const columns = [
    "S. No.",
    "ID",
    "Business Name",
    "Category",
    "Website",
    "Phone",
    "Email",
    "Google",
    "Yelp",
    "Country",
    "State",
    "City",
    "Address",
    "Status",
    "Comment",
    "Created at",
    "Updated at",
  ];
  await page.goto("/businesses");
  await expect(
    page.getByTestId("live-data-table").locator("thead tr").first().locator("th"),
  ).toHaveCount(columns.length);
  for (const name of columns.slice(1))
    await expect(page.getByLabel(`Filter ${name}`, { exact: true })).toBeVisible();
  await page.getByLabel("Filter City", { exact: true }).selectOption("Austin");
  const filtered = await request.get(
    "/api/modules/businesses?export=1&filters=" +
      encodeURIComponent(JSON.stringify({ city: "Austin" })),
  );
  const data = await filtered.json();
  expect(data.total).toBeGreaterThan(0);
  expect(data.rows.every((row: { city: string }) => row.city === "Austin")).toBe(true);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const file = await (await download).path();
  const csv = readFileSync(file!, "utf8");
  expect(csv.split("\r\n")[0]).toBe(columns.map((c) => `"${c}"`).join(","));
  expect(csv.split("\r\n")).toHaveLength(data.total + 1);
  await page.getByLabel("Filter City", { exact: true }).selectOption("");
  const all = await request.get("/api/modules/businesses?export=1");
  const downloadAll = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect(readFileSync((await (await downloadAll).path())!, "utf8").split("\r\n")).toHaveLength(
    (await all.json()).total + 1,
  );
  await page.getByLabel("Search table").fill("no-such-record-xyz");
  await expect(page.getByTestId("no-results")).toBeVisible();
  await page.goto("/categories");
  await expect(page.getByLabel("Filter Parent Categories")).toBeVisible();
  await expect(page.getByLabel("Filter Categories", { exact: true })).toBeVisible();
  await page.goto("/localities");
  await expect(page.getByLabel("Filter ZipCode")).toBeVisible();
  await expect(page.getByLabel("Filter Population")).toBeVisible();
  await expect(page.getByLabel("Filter Timezone")).toBeVisible();
  expect((await request.get("/api/modules/schema-businesses")).status()).toBe(404);
});

test("responsive grids and import form have no overflow or serious accessibility violations", async ({
  page,
}, info) => {
  test.setTimeout(240000);
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 375 ? 667 : width === 768 ? 1024 : 900 });
    for (const route of ["/businesses", "/localities", "/categories", "/imports"]) {
      await page.goto(route);
      await expect(page.getByRole("heading").first()).toBeVisible();
      if (route !== "/imports") await expect(page.getByTestId("live-data-table")).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true);
      const scan = await new AxeBuilder({ page }).analyze();
      expect(
        scan.violations
          .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
          .map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
      ).toEqual([]);
      await page.screenshot({
        path: `test-results/screenshots/${info.project.name}-${route.slice(1)}-${width}.png`,
        fullPage: true,
      });
    }
  }
});

test("logout invalidates the server session and protected API access", async ({ page }) => {
  await page.goto("/imports");
  await expect(page.getByLabel("Import CSV or Excel file")).toBeVisible();
  const sessionCookie = await page.context().cookies();
  expect(sessionCookie.find((c) => c.name === "webkarma_session")?.httpOnly).toBe(true);
  await page.getByText("Web Karma Admin", { exact: true }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  expect((await page.request.get("/api/modules/businesses")).status()).toBe(401);
});
