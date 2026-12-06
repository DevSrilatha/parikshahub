import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createDatabase } from "../services/application-finance/src/db/client.js";

config();

const API = "http://127.0.0.1:3001/api";
const GATEWAY = "http://127.0.0.1:4001";
const EXAM_ID =
  "11111111-1111-4111-8111-111111111111";

async function request(
  url: string,
  method = "GET",
  body?: unknown,
  token?: string,
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined
      ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });

  const data = await response.json();

  return { status: response.status, data };
}

async function main() {
  const db = createDatabase();

  try {
    console.log("=== SCENARIO 1: PAYMENT RECOVERY ===");

    const registration = await request(
      `${API}/auth/register`,
      "POST",
      {
        name: "Payment Scenario Candidate",
        email: `scenario1-${randomUUID()}@example.com`,
        password: "DemoPassword123!",
        dateOfBirth: "1998-06-15",
      },
    );

    assert.ok(
      registration.status === 200 ||
      registration.status === 201,
      JSON.stringify(registration.data),
    );

    const token = registration.data.token;
    assert.ok(token);

    const application = await request(
      `${API}/applications`,
      "POST",
      {
        examId: EXAM_ID,
        districtPreferences: [
          "HYDERABAD",
          "MEDCHAL",
          "RANGAREDDY",
        ],
        requiresAccessibleSeat: false,
        requiresScribe: false,
      },
      token,
    );

    assert.ok(
      application.status === 200 ||
      application.status === 201,
      JSON.stringify(application.data),
    );

    const applicationId =
      application.data.application?.id ??
      application.data.id;

    assert.ok(applicationId);

    console.log("PASS: Candidate and application created");

    const payment = await request(
      `${API}/applications/${applicationId}/pay`,
      "POST",
      { simulateTimeout: true },
      token,
    );

    assert.equal(payment.status, 202);
    assert.equal(payment.data.status, "UNCERTAIN");

    const paymentId = payment.data.id;
    const key = payment.data.idempotency_key;

    assert.ok(paymentId);
    assert.ok(key);

    console.log("PASS: Gateway timeout leaves payment uncertain");

    const gatewayStatus = await request(
      `${GATEWAY}/payments/status?key=${encodeURIComponent(key)}`,
    );

    assert.equal(gatewayStatus.status, 200);
    assert.equal(gatewayStatus.data.amountPaise, 50000);
    assert.equal(gatewayStatus.data.status, "CONFIRMED");

    const gatewayReference =
      gatewayStatus.data.gatewayReference;

    console.log("PASS: Gateway retained the successful charge");

    const invalid = await request(
      `${API}/payments/callback`,
      "POST",
      {},
    );

    assert.equal(invalid.status, 401);

    console.log("PASS: Unsigned callback rejected");

    const first = await request(
      `${GATEWAY}/simulate/callback`,
      "POST",
      {
        idempotencyKey: key,
        delaySeconds: 0,
      },
    );

    assert.equal(first.status, 200);
    assert.equal(first.data.callback.duplicate, false);
    assert.equal(first.data.callback.status, "CONFIRMED");

    console.log("PASS: Signed success callback processed");

    const late = await request(
      `${GATEWAY}/simulate/callback`,
      "POST",
      {
        idempotencyKey: key,
        delaySeconds: 3600,
      },
    );

    assert.equal(late.status, 200);
    assert.equal(late.data.eventId, first.data.eventId);
    assert.equal(late.data.callback.duplicate, true);
    assert.equal(late.data.callback.status, "CONFIRMED");

    assert.equal(
      Date.parse(late.data.virtualDeliveryAt) -
      Date.parse(first.data.virtualDeliveryAt),
      3600000,
    );

    console.log("PASS: Duplicate callback with virtual one-hour delay");

    const conflicting = await request(
      `${GATEWAY}/simulate/callback`,
      "POST",
      {
        idempotencyKey: key,
        conflictingStatus: true,
      },
    );

    assert.equal(conflicting.status, 200);
    assert.equal(
      conflicting.data.callback.status,
      "CONFIRMED",
    );

    console.log("PASS: Conflicting callback cannot reverse confirmation");

    const retries = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(
          `${API}/applications/${applicationId}/pay`,
          "POST",
          { simulateTimeout: false },
          token,
        ),
      ),
    );

    for (const retry of retries) {
      assert.equal(retry.status, 200);
      assert.equal(retry.data.id, paymentId);
      assert.equal(retry.data.status, "CONFIRMED");
    }

    console.log("PASS: Concurrent payment retries reuse one payment");

    const repeatedCharge = await request(
      `${GATEWAY}/payments`,
      "POST",
      {
        idempotencyKey: key,
        amountPaise: 50000,
      },
    );

    assert.equal(
      repeatedCharge.data.gatewayReference,
      gatewayReference,
    );

    console.log("PASS: Gateway idempotency preserves transaction");

    const payments = await db.pool.query(
      `SELECT COUNT(*)::int AS count,
              SUM(amount_paise)::int AS total
       FROM payments
       WHERE application_id=$1
       AND purpose='EXAM_FEE'`,
      [applicationId],
    );

    assert.equal(payments.rows[0].count, 1);
    assert.equal(payments.rows[0].total, 50000);

    const callbacks = await db.pool.query(
      `SELECT COUNT(*)::int AS count
       FROM payment_callbacks
       WHERE payment_id=$1`,
      [paymentId],
    );

    assert.equal(callbacks.rows[0].count, 2);

    const eligibility = await db.pool.query(
      `SELECT COUNT(*)::int AS count
       FROM outbox_events
       WHERE event_type='application.eligible'
       AND envelope->'payload'->>'applicationId'=$1`,
      [applicationId],
    );

    assert.equal(eligibility.rows[0].count, 1);

    const final = await db.pool.query(
      `SELECT status FROM applications WHERE id=$1`,
      [applicationId],
    );

    assert.equal(final.rows[0].status, "ELIGIBLE");

    console.log("PASS: Exactly one INR 500 payment record");
    console.log("PASS: Duplicate callback record prevented");
    console.log("PASS: Exactly one eligibility event");
    console.log("PASS: Application is eligible");

    console.log("\nSCENARIO 1: PASS");
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
