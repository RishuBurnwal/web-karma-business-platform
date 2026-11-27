process.loadEnvFile(".env");
const mysql = (await import("mysql2/promise")).default;
let c;
try {
  c = await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    connectTimeout: 8000,
  });
  const [r] = await c.query("SELECT 1 AS ok");
  console.log("DB DIRECT OK", JSON.stringify(r));
} catch (e) {
  console.log("DB DIRECT FAIL", String(e));
} finally {
  if (c) await c.end();
}
