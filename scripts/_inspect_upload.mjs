import readXlsxFile from "read-excel-file/node";
import { readFileSync } from "node:fs";

function headerInfo(row) {
  const arr = Array.isArray(row) ? row : [];
  const nonEmpty = arr.filter((cell) => cell !== null && cell !== undefined && cell !== "");
  return {
    totalCells: arr.length,
    nonEmpty,
    first20: arr.slice(0, 20).map((c, i) => `${i}:${JSON.stringify(c)}`),
  };
}

// Austin.xlsx — first sheet via index 1
try {
  const sheets = await readXlsxFile("Austin.xlsx", { getSheets: true });
  console.log("AUSTIN getSheets:", JSON.stringify(sheets));
} catch (error) {
  console.log("AUSTIN getSheets error:", String(error).slice(0, 150));
}
try {
  const austin = await readXlsxFile("Austin.xlsx", { sheet: 1 });
  console.log("AUSTIN header:", headerInfo(austin[0]));
  console.log("AUSTIN row1: ", headerInfo(austin[1]));
} catch (error) {
  console.log("AUSTIN read error:", String(error).slice(0, 300));
}

// Rem30.xlsx — first sheet and specific sheets by index
try {
  const sheets = await readXlsxFile("Rem30.xlsx", { getSheets: true });
  console.log(
    "\nREM30 getSheets:",
    JSON.stringify(sheets)?.slice(0, 200),
    "count:",
    sheets?.length,
  );
} catch (error) {
  console.log("\nREM30 getSheets error:", String(error).slice(0, 150));
}
for (const index of [1, 4, 9]) {
  try {
    const rows = await readXlsxFile("Rem30.xlsx", { sheet: index });
    console.log(`\nREM30 sheet#${index} rows=${rows.length}:`, headerInfo(rows[0]));
    console.log("  row1:", headerInfo(rows[1]));
  } catch (error) {
    console.log(`\nREM30 sheet#${index} error:`, String(error).slice(0, 200));
  }
}

// Excel files/businesses.csv
try {
  const csv = readFileSync("Excel files/businesses.csv", "utf8").split(/\r?\n/);
  console.log(`\nEXCEL FOLDER CSV lines=${csv.length}`);
  console.log("  header:", csv[0]);
  console.log("  row1:  ", csv[1]);
  console.log("  row2:  ", csv[2]);
} catch (error) {
  console.log("\nEXCEL FOLDER CSV missing:", String(error));
}
