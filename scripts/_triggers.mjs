process.loadEnvFile(".env");
const c = await (
  await import("mysql2/promise")
).default.createConnection({
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
});
const [t] = await c.query("SHOW TRIGGERS");
console.log(
  "triggers:",
  JSON.stringify(
    t.map((r) => ({
      name: r.Trigger,
      event: r.Event,
      table: r.Table,
      stmt: (r.Statement || "").slice(0, 120),
    })),
    null,
    1,
  ),
);
const [[{ n }]] = await c.query(
  "SELECT COUNT(*) n FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()",
);
console.log("check constraints:", n);
await c.end();
