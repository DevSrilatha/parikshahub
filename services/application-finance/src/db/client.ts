import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { config } from "dotenv";
import { fileURLToPath } from "node:url";

config({
  path: fileURLToPath(new URL("../../../../.env", import.meta.url)),
});

export function createDatabase() {
  const connectionString = process.env.APPLICATION_FINANCE_DATABASE_URL;

  if (!connectionString) {
    throw new Error("Missing database configuration: APPLICATION_FINANCE_DATABASE_URL");
  }

  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });

  return {
    pool,
    db: drizzle(pool),
    close: () => pool.end(),
  };
}
