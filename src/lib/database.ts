import mysql, {
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
  type ExecuteValues,
} from "mysql2/promise";

const required = ["MYSQL_HOST", "MYSQL_USER", "MYSQL_PASSWORD", "MYSQL_DATABASE"] as const;
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required MySQL setting: ${key}`);
}

export const mysqlPool = mysql.createPool({
  host: process.env["MYSQL_HOST"]!,
  port: Number(process.env["MYSQL_PORT"] ?? 3306),
  user: process.env["MYSQL_USER"]!,
  password: process.env["MYSQL_PASSWORD"]!,
  database: process.env["MYSQL_DATABASE"]!,
  charset: "utf8mb4",
  waitForConnections: true,
  connectionLimit: Number(process.env["MYSQL_POOL_LIMIT"] ?? 10),
  connectTimeout: Number(process.env["MYSQL_CONNECT_TIMEOUT"] ?? 12000),
  ...(process.env["MYSQL_SSL"] === "Required" ? { ssl: { rejectUnauthorized: true } } : {}),
  queueLimit: 0,
  decimalNumbers: true,
  dateStrings: true,
});

export async function rows<T extends RowDataPacket = RowDataPacket>(
  sql: string,
  values: ExecuteValues[] = [],
) {
  const [result] = await mysqlPool.execute<T[]>(sql, values);
  return result;
}

export async function execute(sql: string, values: ExecuteValues[] = []) {
  const [result] = await mysqlPool.execute<ResultSetHeader>(sql, values);
  return result;
}

export async function transaction<T>(work: (connection: PoolConnection) => Promise<T>) {
  const connection = await mysqlPool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
