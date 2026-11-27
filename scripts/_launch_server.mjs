import { spawn } from "child_process";
import fs from "fs";

const out = fs.openSync("server.log", "w");
const child = spawn(process.execPath, ["--env-file=.env", ".output/server/index.mjs"], {
  cwd: process.cwd(),
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (d) => fs.writeSync(out, d));
child.stderr.on("data", (d) => fs.writeSync(out, d));
child.unref();
console.log(`launched pid ${child.pid}`);
setTimeout(() => process.exit(0), 800);
