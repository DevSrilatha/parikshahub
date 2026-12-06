import assert from "node:assert/strict";
import { config } from "dotenv";

import {
  createDatabase,
} from "../services/exam-operations/src/db/client.js";

config();

const EXAM_ID =
  "11111111-1111-4111-8111-111111111111";

const db = createDatabase();

const centres = [
  {
    id: "22222222-2222-4222-8222-222222222221",
    code: "DEMO-HYD",
    district: "HYDERABAD",
    name: "Hyderabad Demo Centre",
    address: "Synthetic examination centre, Hyderabad",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    code: "DEMO-MED",
    district: "MEDCHAL",
    name: "Medchal Demo Centre",
    address: "Synthetic examination centre, Medchal",
  },
  {
    id: "22222222-2222-4222-8222-222222222223",
    code: "DEMO-RR",
    district: "RANGAREDDY",
    name: "Rangareddy Demo Centre",
    address: "Synthetic examination centre, Rangareddy",
  },
];

const shifts = [
  {
    id: "33333333-3333-4333-8333-333333333331",
    number: 1,
    start: "2026-12-20T09:00:00+05:30",
    end: "2026-12-20T11:30:00+05:30",
  },
  {
    id: "33333333-3333-4333-8333-333333333332",
    number: 2,
    start: "2026-12-20T12:30:00+05:30",
    end: "2026-12-20T15:00:00+05:30",
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    number: 3,
    start: "2026-12-20T16:00:00+05:30",
    end: "2026-12-20T18:30:00+05:30",
  },
];

async function main() {
  console.log("=== EXAM INVENTORY SEED ===");

  const client = await db.pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
      [EXAM_ID],
    );

    for (const centre of centres) {
      await client.query(
        `INSERT INTO centres
         (id,code,district_id,name,address,status)
         VALUES ($1,$2,$3,$4,$5,'ACTIVE')
         ON CONFLICT (id) DO NOTHING`,
        [
          centre.id,
          centre.code,
          centre.district,
          centre.name,
          centre.address,
        ],
      );
    }

    console.log("PASS: Three centres ensured");

    for (const shift of shifts) {
      await client.query(
        `INSERT INTO shifts
         (id,exam_id,shift_number,starts_at,ends_at)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO NOTHING`,
        [
          shift.id,
          EXAM_ID,
          shift.number,
          shift.start,
          shift.end,
        ],
      );
    }

    console.log("PASS: Three shifts ensured");

    for (const centre of centres) {
      for (const shift of shifts) {
        await client.query(
          `INSERT INTO seats
           (centre_id,shift_id,exam_id,seat_number,
            accessible,scribe_supported,enabled)
           SELECT
             $1,$2,$3,n,
             n%10=0,
             n%20=0,
             true
           FROM generate_series(1,200) n
           ON CONFLICT
             (centre_id,shift_id,seat_number)
           DO NOTHING`,
          [
            centre.id,
            shift.id,
            EXAM_ID,
          ],
        );
      }
    }

    console.log("PASS: Seat inventory ensured");

    const inventory = await client.query(
      `SELECT
         COUNT(*)::int AS total_seats,
         COUNT(*) FILTER (
           WHERE accessible
         )::int AS accessible_seats,
         COUNT(*) FILTER (
           WHERE scribe_supported
         )::int AS scribe_seats,
         COUNT(DISTINCT centre_id)::int AS centres,
         COUNT(DISTINCT shift_id)::int AS shifts
       FROM seats
       WHERE exam_id=$1`,
      [EXAM_ID],
    );

    const result = inventory.rows[0];

    assert.ok(result.total_seats >= 1800);
    assert.ok(result.centres >= 3);
    assert.equal(result.shifts, 3);

    await client.query("COMMIT");

    console.log(JSON.stringify(result,null,2));

    console.log("EXAM INVENTORY SEED: PASS");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.close();
  });
