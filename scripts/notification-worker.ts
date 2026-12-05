import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { createDatabase } from "../services/notification/src/db/client.js";

config();

const db = createDatabase();

async function processOne() {
  const token = randomUUID();

  const claimed = await db.pool.query(
    `WITH pending AS (
       SELECT id FROM notifications
       WHERE channel IN ('SMS','WHATSAPP')
       AND (
         (status IN ('PENDING','FAILED')
          AND next_attempt_at <= now())
         OR
         (status='PROCESSING'
          AND lease_expires_at <= now())
       )
       AND attempts < 5
       ORDER BY created_at
       LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE notifications n
     SET status='PROCESSING',
         claim_token=$1,
         attempts=attempts+1,
         lease_expires_at=now()+interval '30 seconds'
     FROM pending
     WHERE n.id=pending.id
     RETURNING n.*`,
    [token],
  );

  const job = claimed.rows[0];

  if (!job) return false;

  try {
    const contacts = await db.pool.query(
      `SELECT * FROM recipient_contacts
       WHERE candidate_id=$1`,
      [job.candidate_id],
    );

    const contact = contacts.rows[0];

    const recipient = job.channel === "SMS" ? contact?.phone : contact?.whatsapp_number;

    if (!recipient) {
      throw new Error("Missing recipient contact");
    }

    const base =
      job.channel === "SMS"
        ? (process.env.SMS_SIMULATOR_URL ?? "http://127.0.0.1:4002")
        : (process.env.WHATSAPP_SIMULATOR_URL ?? "http://127.0.0.1:4003");

    const response = await fetch(`${base}/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idempotencyKey: job.dedupe_key,
        recipient,
        message: job.payload,
        simulateDrop: job.payload.simulateDrop === true,
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error("Provider request failed");
    }

    const delivery = await response.json();

    if (
      typeof delivery.reference !== "string" ||
      !["ACCEPTED", "DELIVERED"].includes(delivery.status)
    ) {
      throw new Error("Invalid provider response");
    }

    const delivered = delivery.status === "DELIVERED";

    const client = await db.pool.connect();

    try {
      await client.query("BEGIN");

      const updated = await client.query(
        `UPDATE notifications
         SET status=$3::notification_status,
             accepted_at=now(),
             delivered_at=CASE
               WHEN $3::notification_status='DELIVERED' THEN now()
               ELSE NULL
             END,
             claim_token=NULL,
             lease_expires_at=NULL
         WHERE id=$1 AND claim_token=$2
         RETURNING id`,
        [job.id, token, delivered ? "DELIVERED" : "ACCEPTED"],
      );

      if (!updated.rowCount) {
        throw new Error("Notification lease lost");
      }

      await client.query(
        `INSERT INTO delivery_attempts
         (notification_id,attempt_number,provider,
          provider_idempotency_key,provider_reference,
          status,completed_at)
         VALUES ($1,$2,$3,$4,$5,$6,now())
         ON CONFLICT DO NOTHING`,
        [job.id, job.attempts, job.channel, job.dedupe_key, delivery.reference, delivery.status],
      );

      if (!delivered && job.channel === "SMS") {
        await client.query(
          `INSERT INTO notifications
           (event_id,correlation_id,recipient_type,
            recipient_id,candidate_id,
            notification_type,business_reference,
            channel,dedupe_key,payload,status)
           VALUES
           ($1,$2,'CANDIDATE',$3,$4,$5,$6,
            'WHATSAPP',$7,$8::jsonb,'PENDING')
           ON CONFLICT DO NOTHING`,
          [
            job.event_id,
            job.correlation_id,
            job.recipient_id,
            job.candidate_id,
            job.notification_type,
            job.business_reference,
            `${job.dedupe_key}:whatsapp`,
            JSON.stringify(job.payload),
          ],
        );

        console.log("PASS: WhatsApp fallback scheduled");
      }

      await client.query("COMMIT");

      console.log("PASS:", job.channel, delivery.status);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Notification failed:", error);
    await db.pool.query(
      `UPDATE notifications
       SET status=CASE WHEN attempts >= 5
         THEN 'DEAD_LETTERED'::notification_status
         ELSE 'FAILED'::notification_status END,
           claim_token=NULL,
           lease_expires_at=NULL,
           next_attempt_at=now()+interval '5 seconds'
       WHERE id=$1 AND claim_token=$2`,
      [job.id, token],
    );
  }

  return true;
}

async function main() {
  console.log("Notification worker started");

  while (true) {
    const processed = await processOne();

    await setTimeout(processed ? 10 : 1000);
  }
}

main().catch(async (error) => {
  console.error(error);
  await db.close();
  process.exitCode = 1;
});
