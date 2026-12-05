import { config } from "dotenv";
import { createHash, randomUUID } from "node:crypto";
import { issueToken } from "../packages/contracts/src/auth.js";
import { createDatabase } from "../services/exam-operations/src/db/client.js";

config();

const base = "http://localhost:3003/api";
const examId = "11111111-1111-4111-8111-111111111111";

const token = issueToken({
  sub: "demo-scanning-hub",
  role: "SCANNING_HUB",
  hubId: "HUB-001",
});

function hash(value: Buffer | string) {
  return createHash("sha256").update(value).digest("hex");
}

async function request(path: string, method = "GET", body?: unknown, expected?: number) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    ...(body === undefined
      ? {}
      : {
          body: JSON.stringify(body),
        }),
  });

  const result = await response.json();

  if (expected !== undefined) {
    if (response.status !== expected) {
      throw new Error(JSON.stringify(result));
    }
  } else if (!response.ok) {
    throw new Error(JSON.stringify(result));
  }

  return result;
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
  console.log(`PASS: ${message}`);
}

async function main() {
  const db = createDatabase();

  let allocation;

  try {
    const result = await db.pool.query(
      `SELECT a.candidate_id, s.shift_id
       FROM allocations a
       JOIN seats s ON s.id=a.seat_id
       WHERE a.exam_id=$1 AND a.status='ACTIVE'
       LIMIT 1`,
      [examId],
    );

    allocation = result.rows[0];
  } finally {
    await db.close();
  }

  if (!allocation) throw new Error("No allocated candidate");

  const sheet = {
    candidateId: allocation.candidate_id,
    shiftId: allocation.shift_id,
    imageHash: hash(`demo-sheet-${allocation.candidate_id}`),
    objectKey: "demo/sheet.png",
    answers: Array.from({ length: 150 }, (_, i) => (i % 5 === 0 ? null : "A")),
  };

  const bytes = Buffer.from(JSON.stringify([sheet]));

  const part = {
    checksum: hash(bytes),
    content: bytes.toString("base64"),
  };

  const batch = {
    examId,
    batchKey: randomUUID(),
    expectedParts: 2,
    expectedSheets: 2,
    manifestHash: hash([part.checksum, part.checksum].join(":")),
  };

  const session = await request("/uploads", "POST", batch);

  await request(`/uploads/${session.id}/parts/1`, "PUT", part);

  const resumed = await request(`/uploads/${session.id}`);

  assert(resumed.missing.length === 1 && resumed.missing[0] === 2, "Interrupted upload detected");

  await request(`/uploads/${session.id}/complete`, "POST", undefined, 409);

  console.log("PASS: Incomplete batch rejected");

  const duplicate = await request(`/uploads/${session.id}/parts/1`, "PUT", part);

  assert(duplicate.duplicate === true, "Duplicate upload part ignored");

  await request(
    `/uploads/${session.id}/parts/2`,
    "PUT",
    { ...part, checksum: "0".repeat(64) },
    400,
  );

  console.log("PASS: Invalid checksum rejected");

  await request(`/uploads/${session.id}/parts/2`, "PUT", part);

  console.log("PASS: Missing upload part resumed");

  const completed = await request(`/uploads/${session.id}/complete`, "POST");

  assert(completed.status === "COMPLETED", "Batch completed");

  assert(
    completed.inserted <= 1 && completed.inserted + completed.duplicates === 2,
    "Duplicate answer sheet prevented",
  );

  const repeated = await request(`/uploads/${session.id}/complete`, "POST");

  assert(repeated.duplicate === true, "Repeated completion is idempotent");

  console.log(completed);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
