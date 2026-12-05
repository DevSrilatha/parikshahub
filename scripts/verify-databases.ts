import { createDatabase as finance } from "../services/application-finance/src/db/client.js";
import { createDatabase as exam } from "../services/exam-operations/src/db/client.js";
import { createDatabase as evaluation } from "../services/evaluation/src/db/client.js";
import { createDatabase as publication } from "../services/publication/src/db/client.js";
import { createDatabase as notification } from "../services/notification/src/db/client.js";

const databases = [
  ["application_finance_db", finance],
  ["exam_operations_db", exam],
  ["evaluation_db", evaluation],
  ["publication_db", publication],
  ["notification_db", notification],
] as const;

async function main() {
  for (const [expected, createDatabase] of databases) {
    const connection = createDatabase();

    try {
      const result = await connection.pool.query(
        "SELECT current_database() AS database, current_user AS username",
      );

      const actual = result.rows[0];

      if (actual.database !== expected) {
        throw new Error(`Unexpected database: ${actual.database}`);
      }

      console.log(`PASS: ${actual.database} | Owner: ${actual.username}`);
    } finally {
      await connection.close();
    }
  }

  console.log("All five database connections verified.");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
