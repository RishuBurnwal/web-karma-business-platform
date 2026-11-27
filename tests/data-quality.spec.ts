import { expect, test } from "./fixtures";

test("businesses page uses the universal grid and exposes all canonical columns", async ({
  page,
}) => {
  await page.goto("/businesses");
  const table = page.getByTestId("live-data-table");
  await expect(table).toBeVisible();
  await expect(table.locator("thead tr").first().locator("th")).toHaveCount(13);
  await expect(page.getByLabel("Filter Email")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
});

test("quality scan creates live duplicate candidates and missing-cell issues", async ({
  request,
}) => {
  const scan = await request.post("/api/data-quality/scan");
  expect(scan.ok()).toBeTruthy();
  const result = await scan.json();
  expect(result.duplicateCandidates).toBeGreaterThan(0);
  expect(result.missingCells).toBeGreaterThan(0);

  const candidates = await request.get("/api/modules/match-review?pageSize=10");
  expect(candidates.ok()).toBeTruthy();
  expect((await candidates.json()).total).toBeGreaterThan(0);

  const issues = await request.get("/api/modules/data-issues?pageSize=10");
  expect(issues.ok()).toBeTruthy();
  expect((await issues.json()).total).toBeGreaterThan(0);
});

test("duplicate preview recommends the richer survivor and self-merge is rejected", async ({
  request,
}) => {
  const candidates = await request.get(
    "/api/modules/match-review?pageSize=1&filters=%7B%22Status%22%3A%22pending%22%7D",
  );
  const candidate = (await candidates.json()).rows[0];
  expect(candidate).toBeTruthy();

  const preview = await request.get(`/api/match-candidates/${candidate.ID}/preview`);
  expect(preview.ok()).toBeTruthy();
  const body = await preview.json();
  expect(body.recommendedSurvivorId).toBeTruthy();
  expect(body.survivor.completeness).toBeGreaterThanOrEqual(body.duplicate.completeness);

  const selfMerge = await request.post("/api/businesses/merge", {
    data: {
      survivorId: body.survivor.id,
      duplicateId: body.survivor.id,
      candidateId: candidate.ID,
    },
  });
  expect(selfMerge.status()).toBe(400);
});

test("data issue update validates editable fields", async ({ request }) => {
  const response = await request.patch("/api/data-quality/issues/1/not_a_column", {
    data: { value: "x" },
  });
  expect(response.status()).toBe(400);
});
