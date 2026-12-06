import amqp from "amqplib";
import { config } from "dotenv";

import { createDatabase as createFinanceDatabase } from "../services/application-finance/src/db/client.js";

import { createDatabase as createExamDatabase } from "../services/exam-operations/src/db/client.js";

import { validateBusinessPayload } from "../packages/contracts/src/business-events.js";

config();

async function main() {
  const url = process.env.RABBITMQ_URL;

  if (!url) {
    throw new Error("Missing RABBITMQ_URL");
  }

  const finance = createFinanceDatabase();
  const exam = createExamDatabase();
  const connection = await amqp.connect(url);

  try {
    const publisher = await connection.createConfirmChannel();
    const consumer = await connection.createChannel();

    let published = 0;
    let processed = 0;
    let returned = false;

    publisher.on("return", () => {
      returned = true;
    });

    const financeClient = await finance.pool.connect();

    try {
      await financeClient.query("BEGIN");

      const pending = await financeClient.query(
        `SELECT id, envelope
         FROM outbox_events
         WHERE event_type = 'application.eligible'
         AND (
    (
        status IN ('PENDING', 'FAILED')
        AND next_attempt_at <= now()
    )
    OR
    (
        status = 'PROCESSING'
        AND lease_expires_at <= now()
    )
)
         ORDER BY created_at
         LIMIT 1000
         FOR UPDATE SKIP LOCKED`,
      );

      for (const row of pending.rows) {
        returned = false;

        publisher.publish(
          "parikshahub.events",
          "application.eligible",
          Buffer.from(JSON.stringify(row.envelope)),
          {
            persistent: true,
            mandatory: true,
            contentType: "application/json",
            messageId: row.id,
          },
        );

        await publisher.waitForConfirms();

        if (returned) {
          throw new Error("Eligibility event was unroutable");
        }

        await financeClient.query(
          `UPDATE outbox_events
           SET status = 'PUBLISHED',
               published_at = now(), claim_token = NULL, lease_expires_at = NULL
           WHERE id = $1`,
          [row.id],
        );

        published++;
      }

      await financeClient.query("COMMIT");
    } catch (error) {
      await financeClient.query("ROLLBACK");
      throw error;
    } finally {
      financeClient.release();
    }

    for (let i = 0; i < 1000; i++) {
      const message = await consumer.get("exam.eligibility", { noAck: false });

      if (!message) break;

      const client = await exam.pool.connect();

      try {
        const event = JSON.parse(message.content.toString());

        if (event.eventType !== "application.eligible" || event.schemaVersion !== 1) {
          consumer.nack(message, false, true);
          break;
        }

        const data = validateBusinessPayload("application.eligible", event.payload);

        await client.query("BEGIN");

        const registered = await client.query(
          `INSERT INTO processed_events
           (consumer_name, event_id)
           VALUES ('exam.eligibility', $1)
           ON CONFLICT DO NOTHING
           RETURNING event_id`,
          [event.eventId],
        );

        if (registered.rowCount === 1) {
          await client.query(
            `INSERT INTO eligible_candidates
             (candidate_id, application_id, exam_id,
              candidate_name, district_preferences,
              application_time,
              requires_accessible_seat, requires_scribe,
              source_version, eligible)
             VALUES
             ($1,$2,$3,$4,$5,$6,$7,$8,$9,true)
             ON CONFLICT (exam_id, candidate_id)
             DO UPDATE SET
               candidate_name = EXCLUDED.candidate_name,
               district_preferences = EXCLUDED.district_preferences,
               requires_accessible_seat = EXCLUDED.requires_accessible_seat,
               requires_scribe = EXCLUDED.requires_scribe,
               source_version = EXCLUDED.source_version,
               eligible = true
             WHERE eligible_candidates.source_version
               < EXCLUDED.source_version`,
            [
              data.candidateId,
              data.applicationId,
              data.examId,
              data.candidateName,
              data.districtPreferences,
              data.applicationTime,
              data.requiresAccessibleSeat,
              data.requiresScribe,
              data.sourceVersion,
            ],
          );

          processed++;
        }

        await client.query("COMMIT");
        consumer.ack(message);
      } catch (error) {
        await client.query("ROLLBACK");
        consumer.nack(message, false, true);
        throw error;
      } finally {
        client.release();
      }
    }

    console.log({
      published,
      processed,
      status: "SUCCESS",
    });

    await publisher.close();
    await consumer.close();
  } finally {
    await connection.close();
    await finance.close();
    await exam.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});


