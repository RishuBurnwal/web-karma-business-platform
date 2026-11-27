import mysql from "mysql2/promise";
const tables = [
  "countries",
  "localities",
  "categories",
  "sources",
  "businesses",
  "business_categories",
  "source_listings",
  "scrape_targets",
  "scrape_runs",
  "raw_scrape_records",
  "business_merge_events",
];
let connection;
try {
  connection = await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT ?? 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    connectTimeout: Number(process.env.MYSQL_CONNECT_TIMEOUT ?? 12000),
    ...(process.env.MYSQL_SSL === "Required" ? { ssl: { rejectUnauthorized: true } } : {}),
  });
  const counts = {};
  for (const table of tables) {
    const [[row]] = await connection.query(`SELECT COUNT(*) count FROM \`${table}\``);
    counts[table] = Number(row.count);
  }
  const [columns] = await connection.query(
    "SELECT TABLE_NAME tableName,COLUMN_NAME columnName FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,ORDINAL_POSITION",
  );
  console.log(
    JSON.stringify({ ok: true, database: process.env.MYSQL_DATABASE, counts, columns }, null, 2),
  );
} catch (error) {
  console.error(`Database verification failed: ${error.code ?? error.message}`);
  if (error.code === "ER_ACCESS_DENIED_ERROR") {
    console.error(
      `MySQL rejected the configured account at ${process.env.MYSQL_HOST}:${process.env.MYSQL_PORT ?? 3306}. Check the password and the account's allowed remote hosts in SiteGround. The application has no local database fallback.`,
    );
  }
  process.exitCode = 1;
} finally {
  if (connection) await connection.end();
}
