export const importFields = [
  ["", "Keep as source data"],
  ["canonical_name", "Business Name (required)"],
  ["category", "Category (required)"],
  ["parent_category", "Parent Category"],
  ["country", "Country"],
  ["state", "State/County"],
  ["state_abbr", "State Abbr."],
  ["city", "City"],
  ["address_line_1", "Address"],
  ["postal_code", "ZipCode"],
  ["timezone", "Timezone"],
  ["primary_phone", "Phone"],
  ["alt_phone", "Alt Phone"],
  ["primary_email", "Email"],
  ["website_url", "Website"],
  ["status", "Status"],
  ["source", "Source"],
  ["source_record_key", "Source Record Key"],
  ["latitude", "Latitude (source data)"],
  ["longitude", "Longitude (source data)"],
  ["rating", "Rating"],
  ["review_count", "Review Count"],
  ["open_hours", "Open Hours"],
] as const;

const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const aliases: Record<string, string> = {};
for (const [field, label] of importFields)
  if (field) {
    aliases[key(field)] = field;
    aliases[key(label.replace(/ \(.+\)/, ""))] = field;
  }
for (const [field, names] of Object.entries({
  canonical_name: [
    "Name",
    "business_name",
    "Company",
    "Business",
    "Title",
    "Company Name",
    "Organization Name",
  ],
  address_line_1: ["Street Address", "Location", "Full Address"],
  primary_phone: ["Phone Number", "Phone No", "Mobile", "Phone 1"],
  alt_phone: ["Phone 2", "Alternate Phone"],
  primary_email: ["Emails", "Email Address", "E-mail"],
  website_url: ["URL", "Web Address"],
  source_record_key: ["Lead ID"],
  rating: ["Google Rating"],
  review_count: ["reviews_count", "Rating Info"],
  state: ["County", "Region"],
  postal_code: ["ZIP", "Zip Code", "Postal Code"],
  category: ["Categories", "Business Category"],
}))
  for (const name of names) aliases[key(name)] = field;
export const autoMap = (header: string) => aliases[key(header)] ?? "";

export function prepareMatrix(matrix: unknown[][], headerIndex?: number) {
  const index =
    headerIndex ??
    matrix
      .slice(0, 30)
      .findIndex(
        (row) =>
          row.some((cell) => autoMap(String(cell ?? "")) === "canonical_name") &&
          row.filter((cell) => autoMap(String(cell ?? ""))).length >= 2,
      );
  if (index < 0)
    throw new Error("No lead header found. Select a data sheet or specify the header row.");
  const source = matrix[index] ?? [];
  const positions: { header: string; index: number }[] = [];
  const used = new Set<string>();
  const width = matrix
    .slice(index + 1)
    .reduce((max, row) => Math.max(max, row.length), source.length);
  for (let column = 0; column < width; column++) {
    const text = String(source[column] ?? "").trim();
    if (
      !text &&
      !matrix.slice(index + 1).some((row) => row[column] != null && String(row[column]).trim())
    )
      continue;
    const base = text || `Column ${column + 1}`;
    let header = base;
    for (let count = 2; used.has(header); count++) header = `${base} (${count})`;
    used.add(header);
    positions.push({ header, index: column });
  }
  if (positions.length > 500)
    throw new Error("More than 500 populated columns. Split the sheet before uploading.");
  const rows = matrix
    .slice(index + 1)
    .filter((row) => positions.some((p) => String(row[p.index] ?? "").trim()))
    .map((row) =>
      Object.fromEntries(
        positions.map((p) => [
          p.header,
          row[p.index] instanceof Date
            ? (row[p.index] as Date).toISOString()
            : String(row[p.index] ?? "").trim(),
        ]),
      ),
    );
  if (rows.length > 5000)
    throw new Error(
      "More than 5,000 rows. Split the sheet before uploading; no rows were imported.",
    );
  return { headers: positions.map((p) => p.header), rows, headerIndex: index };
}
