import readXlsxFile from "read-excel-file/node";
import { readFileSync } from "node:fs";

const BASE = "http://127.0.0.1:3000";

// ---- Austin.xlsx: first sheet, exactly like the UI parses it ----
const [{ data: austin }] = await readXlsxFile("Austin.xlsx", { getSheets: true });
const [headerRow, ...dataRows] = austin;
const headers = (headerRow ?? []).map((v) => String(v ?? "").trim()).filter(Boolean);
const rows = dataRows.map((values) =>
  Object.fromEntries(headers.map((header, i) => [header, String(values[i] ?? "")])),
);
const mapping = {
  Name: "canonical_name",
  Address: "address_line_1",
  Phone: "primary_phone",
  Website: "website_url",
  Emails: "primary_email",
};
console.log("AUSTIN headers:", headers);
console.log("AUSTIN data rows:", rows.length);

const preview = await fetch(`${BASE}/api/imports/businesses/preview`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ headers, mapping, rows }),
});
console.log("\nAUSTIN preview:", preview.status, (await preview.text()).slice(0, 200));

const apply = await fetch(`${BASE}/api/imports/businesses/apply`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fileName: "Austin.xlsx", mapping, attributes: [], rows }),
});
console.log("\nAUSTIN apply:", apply.status, (await apply.text()).slice(0, 300));

// ---- Excel files/businesses.csv ----
const csv = readFileSync("Excel files/businesses.csv", "utf8");
const lines = csv.split(/\r?\n/).filter((line) => line.trim());
const csvHeaders = lines[0].split(",");
const csvRows = lines
  .slice(1, 6)
  .map((line) =>
    Object.fromEntries(csvHeaders.map((header, i) => [header.trim(), line.split(",")[i] ?? ""])),
  );
console.log("\nCSV headers:", csvHeaders);
const csvPreview = await fetch(`${BASE}/api/imports/businesses/preview`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    headers: csvHeaders,
    mapping: { Phone: "primary_phone", Address: "address_line_1" },
    rows: csvRows,
  }),
});
console.log(
  "\nCSV preview (no name mapping):",
  csvPreview.status,
  (await csvPreview.text()).slice(0, 200),
);
