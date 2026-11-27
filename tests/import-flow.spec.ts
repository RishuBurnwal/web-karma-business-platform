import { expect, test } from "./fixtures";
import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";

// -- Direct MySQL access for write verification (credentials from .env) -------
// First value wins, matching `node --env-file`, so the test always checks the
// same server the app is actually connected to.
const env = process.env;

async function db() {
  return mysql.createConnection({
    host: env.MYSQL_HOST,
    port: Number(env.MYSQL_PORT ?? 3306),
    user: env.MYSQL_USER,
    password: env.MYSQL_PASSWORD,
    database: env.MYSQL_DATABASE,
  });
}

async function countBusinesses(name: string): Promise<number> {
  const connection = await db();
  try {
    const [found] = await connection.execute<{ total: number }[]>(
      "SELECT COUNT(*) total FROM businesses WHERE canonical_name = ?",
      [name],
    );
    return Number(found[0]?.total ?? 0);
  } finally {
    await connection.end();
  }
}

// Unique per-test markers: tests run in parallel across projects and workers,
// so the marker must be unique per test instance to avoid cross-talk.
const createdNames: string[] = [];
function makeImportData() {
  const uid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  // primary_phone carries a MySQL UNIQUE constraint, so every test instance
  // needs its own numbers or parallel imports would 409 on the second insert.
  const phoneA = `+910${Date.now()}1`;
  const phoneB = `+910${Date.now()}2`;
  const nameA = `PW Import Alpha ${uid}`;
  const nameB = `PW Import Beta ${uid}`;
  createdNames.push(nameA, nameB);
  const csv = [
    "Name,Phone,Website,Email",
    `${nameA},${phoneA},https://example.com/${uid}-alpha,alpha-${uid}@example.com`,
    `${nameB},${phoneB},https://example.com/${uid}-beta,`,
    "",
  ].join("\n");
  return {
    nameA,
    nameB,
    uid,
    phoneA,
    phoneB,
    file: { name: "pw-import.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") },
  };
}

async function mapColumnsAndApply(
  page: import("@playwright/test").Page,
  { apply }: { apply: boolean },
) {
  await page.getByLabel("Default category").fill("Florist");
  await page.getByLabel("Default country").fill("US");
  await page.getByLabel("Default city").fill("Austin");
  await page.getByLabel("Default source").fill("playwright");
  await page.getByLabel("Verify with rollback").uncheck();
  await page.getByLabel("Map Phone").selectOption("primary_phone");
  await page.getByLabel("Map Website").selectOption("website_url");
  await page.getByLabel("Map Email").selectOption("primary_email");
  if (apply) await page.getByRole("button", { name: "Apply to MySQL" }).click();
}

test.afterAll(async () => {
  // Remove only the rows this worker created.
  if (!createdNames.length) return;
  const connection = await db();
  try {
    const placeholders = createdNames.map(() => "?").join(", ");
    await connection.execute(
      `DELETE r FROM raw_scrape_records r JOIN source_listings sl ON sl.id=r.source_listing_id JOIN businesses b ON b.id=sl.business_id WHERE b.canonical_name IN (${placeholders})`,
      createdNames,
    );
    await connection.execute(
      `DELETE sl FROM source_listings sl JOIN businesses b ON b.id=sl.business_id WHERE b.canonical_name IN (${placeholders})`,
      createdNames,
    );
    await connection.execute(
      `DELETE FROM businesses WHERE canonical_name IN (${placeholders})`,
      createdNames,
    );
  } finally {
    await connection.end();
  }
});

test("CSV upload, column remap, preview writes nothing, apply pushes rows into MySQL", async ({
  page,
}) => {
  const { nameA, nameB, uid, phoneA, phoneB, file } = makeImportData();

  await page.goto("/imports");

  // 1. Upload the CSV through the real file input.
  await page.getByLabel("Import CSV or Excel file").setInputFiles(file);
  await expect(page.getByRole("status")).toContainText("2 rows loaded locally");

  // 2. The header "Name" is auto-mapped; confirm, then remap the rest.
  await expect(page.getByLabel("Map Name")).toHaveValue("canonical_name");
  await mapColumnsAndApply(page, { apply: false });

  // 3. Preview validates without any database write.
  await page.getByRole("button", { name: "Preview validation" }).click();
  await expect(page.getByRole("status")).toContainText(
    "2 valid rows; 0 need attention. Nothing has been written.",
  );
  expect(await countBusinesses(nameA)).toBe(0);
  expect(await countBusinesses(nameB)).toBe(0);

  // 4. Apply runs the audited MySQL transaction.
  await page.getByRole("button", { name: "Apply to MySQL" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Import complete: 2 inserted, 0 updated, 0 matched (preserved), 0 rejected.",
  );

  // 5. Rows are really in the SQL server, with mapped values intact.
  const connection = await db();
  try {
    const [rows] = await connection.execute<
      {
        canonical_name: string;
        primary_phone: string;
        website_url: string;
        website_domain: string;
        primary_email: string | null;
        normalized_name: string;
      }[]
    >(
      "SELECT canonical_name, primary_phone, website_url, website_domain, primary_email, normalized_name FROM businesses WHERE canonical_name IN (?, ?) ORDER BY canonical_name",
      [nameA, nameB],
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      canonical_name: nameA,
      primary_phone: phoneA,
      website_url: `https://example.com/${uid}-alpha`,
      website_domain: "example.com",
      primary_email: `alpha-${uid}@example.com`,
    });
    expect(rows[1]).toMatchObject({
      canonical_name: nameB,
      primary_phone: phoneB,
      website_url: `https://example.com/${uid}-beta`,
      primary_email: null, // left empty in the CSV, stored as SQL NULL
    });
    expect(String(rows[0].normalized_name)).toContain("pw import alpha");
  } finally {
    await connection.end();
  }

  // 6. The app's own MySQL-backed API serves the imported rows.
  const grid = await page.request.get(
    `/api/modules/businesses?page=0&pageSize=5&q=${encodeURIComponent(uid)}`,
  );
  expect(grid.ok()).toBeTruthy();
  expect((await grid.json()).total).toBe(2);

  // 7. Re-importing the same file updates in place instead of duplicating.
  await page.getByLabel("Import CSV or Excel file").setInputFiles(file);
  await expect(page.getByLabel("Map Name")).toHaveValue("canonical_name");
  await mapColumnsAndApply(page, { apply: true });
  await expect(page.getByRole("status")).toContainText(
    "Import complete: 0 inserted, 0 updated, 2 matched (preserved), 0 rejected.",
  );
  expect(await countBusinesses(nameA)).toBe(1);
  expect(await countBusinesses(nameB)).toBe(1);
});

test("preview rejects a mapping without a canonical-name column", async ({ page }) => {
  const { nameA, file } = makeImportData();

  await page.goto("/imports");
  await page.getByLabel("Import CSV or Excel file").setInputFiles(file);
  // Remove the auto-mapping so no column feeds canonical_name.
  await page.getByLabel("Map Name").selectOption("");
  await page.getByRole("button", { name: "Preview validation" }).click();
  await expect(page.getByRole("status")).toContainText("Map one source column to Business Name.");
  expect(await countBusinesses(nameA)).toBe(0);
});
