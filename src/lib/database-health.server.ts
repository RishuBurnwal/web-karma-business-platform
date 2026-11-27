import { rows } from "./database";

export function databaseFailure(error: unknown) {
  const code = (error as { code?: string })?.code ?? "MYSQL_ERROR";
  const messages: Record<string, string> = {
    ER_ACCESS_DENIED_ERROR:
      "Live MySQL rejected authentication (1045). Check MYSQL_USER and MYSQL_PASSWORD in .env and the account's server access grants, then restart the app.",
    ER_DBACCESS_DENIED_ERROR: "The MySQL account does not have access to the configured database.",
    ER_BAD_DB_ERROR: "The configured MySQL database does not exist.",
    ECONNREFUSED: "The live MySQL server refused the connection.",
    ETIMEDOUT: "The live MySQL connection timed out.",
    ENOTFOUND: "The live MySQL hostname could not be resolved.",
    ER_NO_SUCH_TABLE: "A required table is missing from the live database.",
  };
  return {
    code,
    error: messages[code] ?? "Live MySQL query failed. Check SQL Health and the server log.",
  };
}

export async function databaseHealth() {
  const started = Date.now();
  const target = {
    database: "mysql",
    host: process.env["MYSQL_HOST"],
    port: Number(process.env["MYSQL_PORT"] ?? 3306),
    schema: process.env["MYSQL_DATABASE"],
  };
  try {
    const [server] = await rows(
      "SELECT DATABASE() schemaName, VERSION() version, CURRENT_TIMESTAMP serverTime",
    );
    const [counts] = await rows(`SELECT
      (SELECT COUNT(*) FROM businesses) businesses,
      (SELECT COUNT(*) FROM categories) categories,
      (SELECT COUNT(*) FROM localities) locations`);
    return {
      ...target,
      ok: true,
      status: "Connected",
      schema: server?.["schemaName"],
      version: server?.["version"],
      serverTime: server?.["serverTime"],
      counts,
      checkedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
    };
  } catch (error) {
    return {
      ...target,
      ok: false,
      status: "Unavailable",
      ...databaseFailure(error),
      checkedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
    };
  }
}
