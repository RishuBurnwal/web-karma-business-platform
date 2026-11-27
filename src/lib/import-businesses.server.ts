import { createHash } from "node:crypto";
import type { ExecuteValues, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { mysqlPool } from "./database";
import { importFields } from "./import-fields";

type InputRow = Record<string, unknown>;
type ImportBody = {
  rows?: InputRow[];
  mapping?: Record<string, string>;
  defaults?: Record<string, string>;
  fileName?: string;
  sheetName?: string;
  attributes?: string[];
  rollback?: boolean;
};
const text = (v: unknown) => (v == null ? "" : String(v).trim());
const normalized = (v: string) => v.toLowerCase().replace(/\s+/g, " ").trim();
const slug = (v: string) =>
  normalized(v)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "") || createHash("sha256").update(v).digest("hex").slice(0, 30);
const countries: Record<string, [string, string]> = {
  us: ["US", "United States"],
  usa: ["US", "United States"],
  "united states": ["US", "United States"],
  "united states of america": ["US", "United States"],
  in: ["IN", "India"],
  india: ["IN", "India"],
  uk: ["GB", "United Kingdom"],
  gb: ["GB", "United Kingdom"],
  "united kingdom": ["GB", "United Kingdom"],
  ca: ["CA", "Canada"],
  canada: ["CA", "Canada"],
  au: ["AU", "Australia"],
  australia: ["AU", "Australia"],
};
const phoneKey = (phone: string, country: string) => {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (phone.startsWith("+") && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  if (["US", "CA"].includes(country) && digits.length === 10) return `+1${digits}`;
  if (["US", "CA"].includes(country) && digits.length === 11 && digits.startsWith("1"))
    return `+${digits}`;
  if (country === "IN" && digits.length === 10) return `+91${digits}`;
  return null;
};
export function validateImport(body: ImportBody) {
  if (!Array.isArray(body.rows) || !body.rows.length || body.rows.length > 5000)
    throw new Error("Supply between 1 and 5,000 rows. No rows are silently truncated.");
  const allowed = new Set<string>(importFields.map(([field]) => field).filter(Boolean));
  const mapped = Object.entries(body.mapping ?? {}).filter(([, field]) => field);
  if (mapped.some(([, field]) => !allowed.has(field)))
    throw new Error("Unknown destination field.");
  if (new Set(mapped.map(([, field]) => field)).size !== mapped.length)
    throw new Error("Map each destination only once; duplicate destinations would overwrite data.");
  if (!mapped.some(([, field]) => field === "canonical_name"))
    throw new Error("Map one source column to Business Name.");
  const prepared = body.rows.map((input, index) => {
    const v: Record<string, string> = Object.fromEntries(
      mapped.map(([header, field]) => [field, text(input[header])]),
    );
    for (const [field, value] of Object.entries(body.defaults ?? {}))
      if (!v[field]) v[field] = text(value);
    const originalAddress = v["address_line_1"] ?? "";
    const parts = originalAddress
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    const tail = parts.at(-1)?.match(/^([A-Za-z]{2})\s*(\d{5}(?:-\d{4})?)?$/);
    // Actual row geography wins over the search defaults, as in the Python importer.
    const explicitCity = mapped.some(([header, field]) => field === "city" && text(input[header]));
    if (tail && parts.length >= 2 && !explicitCity) {
      v["city"]! = parts.at(-2)!.replace(/^Private Address in\s*/i, "");
      v["state_abbr"] = tail[1]!;
      v["postal_code"] ||= tail[2] ?? "";
      v["address_line_1"] = parts.slice(0, -2).join(", ") || originalAddress;
    }
    const country =
      countries[normalized(v["country"] ?? "")] ??
      (/^[a-z]{2}$/i.test(v["country"] ?? "")
        ? [v["country"]!.toUpperCase(), v["country"]!.toUpperCase()]
        : null);
    const errors: string[] = [];
    for (const field of ["canonical_name", "category", "city", "source"])
      if (!v[field])
        errors.push(`${field === "canonical_name" ? "Business Name" : field} is required`);
    if (!country) errors.push("Country must be a supported name or two-letter ISO code");
    v["status"]! = normalized(v["status"]! || "active");
    if (["closed", "permanently closed", "temporarily closed"].includes(v["status"]!))
      v["status"] = "inactive";
    if (["open", "operational"].includes(v["status"]!)) v["status"] = "active";
    if (!["active", "inactive"].includes(v["status"]!))
      errors.push("Status must be active or inactive");
    for (const [field, max] of [
      ["canonical_name", 300],
      ["category", 180],
      ["city", 180],
      ["address_line_1", 300],
      ["primary_phone", 80],
    ] as const)
      if ((v[field]?.length ?? 0) > max) errors.push(`${field} exceeds ${max} characters`);
    for (const [field, min, max] of [
      ["latitude", -90, 90],
      ["longitude", -180, 180],
      ["rating", 0, 5],
    ] as const) {
      if (
        v[field] &&
        (!Number.isFinite(Number(v[field])) || Number(v[field]) < min || Number(v[field]) > max)
      )
        errors.push(`${field} is invalid`);
    }
    return { input, v, country, originalAddress, errors, row: index + 1 };
  });
  return {
    prepared,
    errors: prepared
      .filter((row) => row.errors.length)
      .map((row) => ({ row: row.row, error: row.errors.join("; ") })),
  };
}

export async function applyImport(body: ImportBody) {
  const { prepared, errors } = validateImport(body);
  // Validation and apply use the same rules; reject atomically before any writes.
  if (errors.length) return { validationErrors: errors };
  const c = await mysqlPool.getConnection();
  const query = async (sql: string, params: ExecuteValues[] = []) =>
    (await c.execute<RowDataPacket[]>(sql, params))[0];
  const write = async (sql: string, params: ExecuteValues[] = []) =>
    (await c.execute<ResultSetHeader>(sql, params))[0];
  const references = new Map<string, number>();
  const ensure = async (
    select: string,
    keys: ExecuteValues[],
    insert: string,
    values: ExecuteValues[],
  ) => {
    const key = JSON.stringify([select, keys]);
    if (references.has(key)) return references.get(key)!;
    const existing = (await query(select, keys))[0];
    const id = existing ? Number(existing["id"]) : (await write(insert, values)).insertId;
    references.set(key, id);
    return id;
  };
  let inserted = 0,
    matched = 0,
    listings = 0;
  const runs = new Map<number, { id: number; found: number; inserted: number; matched: number }>();
  const businessIds: number[] = [];
  try {
    await c.beginTransaction();
    for (const row of prepared) {
      const v = row.v;
      const country = row.country!;
      const countryId = await ensure(
        "SELECT id FROM countries WHERE iso2=?",
        [country[0]],
        "INSERT INTO countries(iso2,name) VALUES(?,?)",
        country,
      );
      const state = v["state_abbr"] || v["state"] || "";
      const localityKey = [
        country[0],
        state.replace(/[^a-z0-9]/gi, "").toUpperCase(),
        v["city"]!.replace(/[^a-z0-9]+/gi, "_")
          .replace(/^_|_$/g, "")
          .toUpperCase(),
      ]
        .filter(Boolean)
        .join(":");
      const localityId = await ensure(
        "SELECT id FROM localities WHERE locality_key=?",
        [localityKey],
        "INSERT INTO localities(country_id,locality_key,locality_name,normalized_name,state_name,admin1_code,postal_code_hint,timezone) VALUES(?,?,?,?,?,?,?,?)",
        [
          countryId,
          localityKey,
          v["city"]!,
          normalized(v["city"]!),
          v["state"] || null,
          v["state_abbr"] || (state.length <= 3 ? state : null),
          v["postal_code"] || null,
          v["timezone"] || null,
        ],
      );
      const parentId = v["parent_category"]
        ? await ensure(
            "SELECT id FROM categories WHERE slug=?",
            [slug(v["parent_category"])],
            "INSERT INTO categories(name,slug) VALUES(?,?)",
            [v["parent_category"], slug(v["parent_category"])],
          )
        : null;
      const categoryId = await ensure(
        "SELECT id FROM categories WHERE slug=?",
        [slug(v["category"]!)],
        "INSERT INTO categories(name,slug,parent_id) VALUES(?,?,?)",
        [v["category"]!, slug(v["category"]!), parentId],
      );
      const sourceId = await ensure(
        "SELECT id FROM sources WHERE code=?",
        [slug(v["source"]!)],
        "INSERT INTO sources(code,name) VALUES(?,?)",
        [slug(v["source"]!), v["source"]!],
      );
      const targetId = await ensure(
        "SELECT id FROM scrape_targets WHERE source_id=? AND category_id=? AND locality_id=? AND query_variant='default'",
        [sourceId, categoryId, localityId],
        "INSERT INTO scrape_targets(source_id,category_id,locality_id,query_variant,query_text) VALUES(?,?,?,'default',?)",
        [sourceId, categoryId, localityId, `${v["category"]!} in ${v["city"]!}`],
      );
      let run = runs.get(targetId);
      if (!run) {
        const result = await write(
          "INSERT INTO scrape_runs(scrape_target_id,status,started_at,worker_name) VALUES(?,'running',NOW(),'dashboard_import')",
          [targetId],
        );
        run = { id: result.insertId, found: 0, inserted: 0, matched: 0 };
        runs.set(targetId, run);
      }
      run.found++;
      const key =
        v["source_record_key"] ||
        createHash("sha256")
          .update(`${normalized(v["canonical_name"]!)}|${row.originalAddress.toLowerCase().trim()}`)
          .digest("hex");
      const phone = v["primary_phone"] || "";
      const e164 = phoneKey(phone, country[0]!);
      // Check stable source identity first, including records without a phone.
      const previous = (
        await query(
          "SELECT sl.business_id id FROM source_listings sl JOIN businesses b ON b.id=sl.business_id WHERE sl.source_id=? AND sl.source_record_key=? AND b.status<>'merged'",
          [sourceId, key],
        )
      )[0];
      const owner =
        previous ??
        (phone
          ? (
              await query(
                "SELECT id FROM businesses WHERE status<>'merged' AND ((? IS NOT NULL AND phone_e164=?) OR primary_phone=?) ORDER BY id LIMIT 1",
                [e164, e164, phone],
              )
            )[0]
          : undefined);
      let businessId: number;
      if (owner) {
        businessId = Number(owner["id"]);
        matched++;
        run.matched++;
        // Existing canonical values and timestamps are deliberately preserved.
      } else {
        let websiteDomain: string | null = null;
        if (v["website_url"]) {
          try {
            websiteDomain = new URL(
              v["website_url"].startsWith("http")
                ? v["website_url"]
                : `https://${v["website_url"]}`,
            ).hostname.replace(/^www\./, "");
          } catch {
            /* keep the original URL */
          }
        }
        const result = await write(
          `INSERT INTO businesses(locality_id,canonical_name,normalized_name,address_line_1,postal_code,primary_phone,phone_e164,primary_email,website_url,website_domain,status,locality_resolution_method) VALUES(?,?,?,?,?,?,?,?,?,?,?,'address_parse')`,
          [
            localityId,
            v["canonical_name"]!,
            normalized(v["canonical_name"]!),
            v["address_line_1"] || null,
            v["postal_code"] || null,
            phone || null,
            e164,
            v["primary_email"]?.split(/[,;]/)[0]?.trim() || null,
            v["website_url"] || null,
            websiteDomain,
            v["status"]!,
          ],
        );
        businessId = result.insertId;
        inserted++;
        run.inserted++;
      }
      businessIds.push(businessId);
      await write("INSERT IGNORE INTO business_categories(business_id,category_id) VALUES(?,?)", [
        businessId,
        categoryId,
      ]);
      let listingId = Number(
        (
          await query("SELECT id FROM source_listings WHERE source_id=? AND source_record_key=?", [
            sourceId,
            key,
          ])
        )[0]?.["id"] ?? 0,
      );
      if (!listingId) {
        const result = await write(
          `INSERT INTO source_listings(source_id,business_id,source_record_key,key_method,source_name,source_address,source_phone,source_website,source_postal_code,source_latitude,source_longitude,rating,review_count,source_status,match_status,raw_payload) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,'matched',?)`,
          [
            sourceId,
            businessId,
            key,
            v["source_record_key"] ? "external_id" : "name_address_hash",
            v["canonical_name"]!,
            row.originalAddress || null,
            phone || null,
            v["website_url"] || null,
            v["postal_code"] || null,
            v["latitude"] ? Number(v["latitude"]) : null,
            v["longitude"] ? Number(v["longitude"]) : null,
            v["rating"] ? Number(v["rating"]) : null,
            v["review_count"] ? Number(v["review_count"].replace(/[^0-9]/g, "")) || null : null,
            v["status"]!,
            JSON.stringify({
              original: row.input,
              mapped: v,
              fileName: body.fileName,
              sheetName: body.sheetName,
              customAttributes: Object.fromEntries(
                (body.attributes ?? []).map((h) => [h, row.input[h]]),
              ),
            }),
          ],
        );
        listingId = result.insertId;
        listings++;
      }
      await write(
        "INSERT INTO raw_scrape_records(scrape_run_id,source_record_key,raw_payload,parse_status,source_listing_id) VALUES(?,?,?,'parsed',?) ON DUPLICATE KEY UPDATE source_listing_id=VALUES(source_listing_id)",
        [run.id, key, JSON.stringify(row.input), listingId],
      );
    }
    for (const run of runs.values())
      await write(
        "UPDATE scrape_runs SET status='succeeded',completed_at=NOW(),records_found=?,records_inserted=?,records_matched=?,records_updated=0,records_failed=0 WHERE id=?",
        [run.found, run.inserted, run.matched, run.id],
      );
    // Read back within the same transaction before rollback/commit.
    const persisted = businessIds.length
      ? await query(
          `SELECT b.id,b.canonical_name,b.locality_id,COUNT(bc.category_id) categoryCount FROM businesses b JOIN business_categories bc ON bc.business_id=b.id WHERE b.id IN (${businessIds.map(() => "?").join(",")}) GROUP BY b.id,b.canonical_name,b.locality_id`,
          businessIds,
        )
      : [];
    if (body.rollback) await c.rollback();
    else await c.commit();
    return {
      businessIds: body.rollback ? [] : businessIds,
      inserted,
      matched,
      updated: 0,
      rejected: 0,
      listings,
      runIds: [...runs.values()].map((r) => r.id),
      rolledBack: Boolean(body.rollback),
      verifiedRows: persisted.length,
    };
  } catch (error) {
    await c.rollback();
    throw error;
  } finally {
    c.release();
  }
}
