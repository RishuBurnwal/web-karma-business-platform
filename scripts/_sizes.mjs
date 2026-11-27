import fs from "fs";
const files = [
  "src/mysql-api.ts",
  "src/components/shared/live-module-table.tsx",
  "src/lib/api.ts",
  "src/lib/format.ts",
  "src/lib/types.ts",
  "src/lib/database.ts",
  "src/lib/error-capture.ts",
  "src/lib/app-state.tsx",
  "src/router.tsx",
  "src/start.ts",
  "src/routes/businesses.index.tsx",
  "src/routes/schema-explorer.tsx",
  "src/routes/__root.tsx",
];
for (const f of files) {
  try {
    const st = fs.statSync(f);
    const lines = fs.readFileSync(f, "utf8").split("\n").length;
    console.log(`${f}\t${st.size} bytes\t${lines} lines`);
  } catch (e) {
    console.log(`${f}\tMISSING`);
  }
}
import fs2 from "fs";
const dir = "src/lib/mock";
try {
  for (const f of fs2.readdirSync(dir)) console.log(`src/lib/mock/${f}`);
} catch (e) {
  console.log("no mock dir");
}
