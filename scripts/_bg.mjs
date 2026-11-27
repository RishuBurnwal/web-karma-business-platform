import { spawn } from "child_process";
import fs from "fs";
const shellCmd = process.argv[2];
const logFile = process.argv[3] ?? "cmd.log";
const out = fs.openSync(logFile, "w");
const child = spawn("cmd.exe", ["/d", "/s", "/c", shellCmd], {
  cwd: process.cwd(),
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});
child.stdout.on("data", (d) => fs.writeSync(out, d));
child.stderr.on("data", (d) => fs.writeSync(out, d));
child.unref();
console.log(`spawned: ${shellCmd} -> ${logFile}`);
setTimeout(() => process.exit(0), 600);
