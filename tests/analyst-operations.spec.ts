import { expect, test } from "./fixtures";

test("business API supports filtered reads and controlled updates", async ({ request }) => {
  const list = await request.get("/api/businesses?status=active&limit=1");
  expect(list.ok()).toBeTruthy();
  const business = (await list.json()).rows[0];
  expect(business).toBeTruthy();

  const update = await request.patch(`/api/businesses/${business.id}`, {
    data: { canonicalName: business.name },
  });
  expect(update.status()).toBe(200);
});

test("a duplicate candidate can be created and reviewed without a 404", async ({ request }) => {
  const list = await request.get("/api/businesses?limit=2");
  const businesses = (await list.json()).rows;
  expect(businesses.length).toBeGreaterThanOrEqual(2);

  const candidate = await request.post("/api/match-candidates", {
    data: { businessAId: businesses[0].id, businessBId: businesses[1].id, matchScore: 0.92 },
  });
  expect([201, 409]).toContain(candidate.status());
  if (candidate.status() === 409) return;

  const review = await request.patch(`/api/match-candidates/${(await candidate.json()).id}`, {
    data: { decision: "rejected" },
  });
  expect(review.status()).toBe(200);
});

test("import preview validates mappings before any database write", async ({ request }) => {
  const preview = await request.post("/api/imports/businesses/preview", {
    data: {
      defaults: { category: "Florist", country: "US", city: "Austin", source: "test" },
      headers: ["Company", "Phone"],
      mapping: { Company: "canonical_name", Phone: "primary_phone" },
      rows: [{ Company: "Playwright Preview", Phone: "+919999999999" }],
    },
  });
  expect(preview.status()).toBe(200);
  expect((await preview.json()).validRows).toBe(1);
});
