import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { randomUUID, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { verifyToken } from "@parikshahub/packages-contracts";
import { createDatabase } from "../db/client.js";

export const paymentRouter = Router();

let database: ReturnType<typeof createDatabase> | undefined;

function pool() {
  database ??= createDatabase();
  return database.pool;
}

const gateway = () => process.env.PAYMENT_SIMULATOR_URL ?? "http://127.0.0.1:4001";

class PaymentError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function candidate(req: Request): string {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    throw new PaymentError(401, "Authentication required");
  }

  try {
    const claims = verifyToken(header.slice(7));

    if (claims.role !== "CANDIDATE") {
      throw new PaymentError(403, "Access denied");
    }

    return z.string().uuid().parse(claims.sub);
  } catch (error) {
    if (error instanceof PaymentError) throw error;
    throw new PaymentError(401, "Invalid token");
  }
}

function route(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res).catch(next);
  };
}

const gatewayResponse = z.object({
  gatewayReference: z.string().uuid(),
  idempotencyKey: z.string(),
  amountPaise: z.literal(50000),
  status: z.literal("CONFIRMED"),
});

async function reconcile(paymentId: string) {
  const lookup = await pool().query("SELECT * FROM payments WHERE id = $1", [paymentId]);

  const payment = lookup.rows[0];

  if (!payment) {
    throw new PaymentError(404, "Payment not found");
  }

  if (payment.status === "CONFIRMED") {
    return payment;
  }

  let confirmed;

  try {
    const response = await fetch(
      `${gateway()}/payments/status?key=${encodeURIComponent(payment.idempotency_key)}`,
      { signal: AbortSignal.timeout(5000) },
    );

    if (!response.ok) return payment;

    confirmed = gatewayResponse.parse(await response.json());

    if (confirmed.idempotencyKey !== payment.idempotency_key) {
      throw new Error("Gateway reference mismatch");
    }
  } catch {
    return payment;
  }

  const client = await pool().connect();

  try {
    await client.query("BEGIN");

    const applicationResult = await client.query(
      `SELECT a.*, c.name AS candidate_name
       FROM applications a
       JOIN candidates c ON c.id = a.candidate_id
       WHERE a.id = $1
       FOR UPDATE OF a`,
      [payment.application_id],
    );

    const application = applicationResult.rows[0];

    const updated = await client.query(
      `UPDATE payments
       SET status = 'CONFIRMED',
           gateway_reference = $2,
           confirmed_at = now(),
           updated_at = now()
       WHERE id = $1
         AND status <> 'CONFIRMED'
       RETURNING *`,
      [paymentId, confirmed.gatewayReference],
    );

    if (updated.rowCount === 1 && application.status === "FEE_PENDING") {
      await client.query(
        `UPDATE applications
         SET status = 'ELIGIBLE', updated_at = now()
         WHERE id = $1`,
        [application.id],
      );

      const event = {
        eventId: randomUUID(),
        eventType: "application.eligible",
        schemaVersion: 1,
        correlationId: randomUUID(),
        occurredAt: new Date().toISOString(),
        source: "application-finance",
        payload: {
          applicationId: application.id,
          candidateId: application.candidate_id,
          candidateName: application.candidate_name,
          examId: application.exam_id,
          districtPreferences: application.district_preferences,
          applicationTime: new Date(application.submitted_at).toISOString(),
          requiresAccessibleSeat: application.requires_accessible_seat,
          requiresScribe: application.requires_scribe,
          sourceVersion: 1,
        },
      };

      await client.query(
        `INSERT INTO outbox_events
         (id, event_type, schema_version, envelope)
         VALUES ($1, $2, $3, $4::jsonb)`,
        [event.eventId, event.eventType, event.schemaVersion, JSON.stringify(event)],
      );
    }

    const result = await client.query("SELECT * FROM payments WHERE id = $1", [paymentId]);

    await client.query("COMMIT");

    return result.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

paymentRouter.post(
  "/applications/:id/pay",
  route(async (req, res) => {
    const candidateId = candidate(req);
    const applicationId = z.string().uuid().parse(req.params.id);

    const body = z
      .object({
        simulateTimeout: z.boolean().default(false),
      })
      .parse(req.body ?? {});

    const client = await pool().connect();
    let payment;

    try {
      await client.query("BEGIN");

      const result = await client.query(
        `SELECT * FROM applications
         WHERE id = $1 AND candidate_id = $2
         FOR UPDATE`,
        [applicationId, candidateId],
      );

      const application = result.rows[0];

      if (!application) {
        throw new PaymentError(404, "Application not found");
      }

      const existing = await client.query(
        `SELECT * FROM payments
         WHERE application_id = $1
         AND purpose = 'EXAM_FEE'`,
        [applicationId],
      );

      payment = existing.rows[0];

      if (application.status !== "FEE_PENDING" && !(payment && application.status === "ELIGIBLE")) {
        throw new PaymentError(409, "Application is not payable");
      }

      if (!payment) {
        const created = await client.query(
          `INSERT INTO payments
           (application_id, purpose, amount_paise,
            currency, idempotency_key, status)
           VALUES
           ($1, 'EXAM_FEE', 50000, 'INR', $2, 'PENDING')
           RETURNING *`,
          [applicationId, randomUUID()],
        );

        payment = created.rows[0];
      }

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    if (payment.status === "CONFIRMED") {
      res.json(payment);
      return;
    }

    let accepted: boolean;

    try {
      const response = await fetch(`${gateway()}/payments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          idempotencyKey: payment.idempotency_key,
          amountPaise: 50000,
          simulateTimeout: body.simulateTimeout,
        }),
        signal: AbortSignal.timeout(5000),
      });

      accepted = response.ok;
    } catch {
      accepted = false;
    }

    if (accepted) {
      res.json(await reconcile(payment.id));
      return;
    }

    await pool().query(
      `UPDATE payments
       SET status = 'UNCERTAIN', updated_at = now()
       WHERE id = $1
         AND status <> 'CONFIRMED'`,
      [payment.id],
    );

    const current = await pool().query("SELECT * FROM payments WHERE id = $1", [payment.id]);

    res.status(202).json(current.rows[0]);
  }),
);

paymentRouter.post(
  "/payments/:id/reconcile",
  route(async (req, res) => {
    const candidateId = candidate(req);
    const paymentId = z.string().uuid().parse(req.params.id);

    const result = await pool().query(
      `SELECT p.id FROM payments p
       JOIN applications a ON a.id = p.application_id
       WHERE p.id = $1 AND a.candidate_id = $2`,
      [paymentId, candidateId],
    );

    if (!result.rowCount) {
      throw new PaymentError(404, "Payment not found");
    }

    res.json(await reconcile(paymentId));
  }),
);

const callbackSchema = z.object({
  eventId: z.string().min(1).max(200),
  idempotencyKey: z.string().min(1),
  gatewayReference: z.string().uuid(),
  amountPaise: z.literal(50000),
  status: z.enum(["CONFIRMED", "FAILED"]),
  occurredAt: z.string().datetime(),
});

paymentRouter.post(
  "/payments/callback",
  route(async (req, res) => {
    const secret = process.env.PAYMENT_CALLBACK_SECRET;

    if (!secret) {
      throw new PaymentError(
        503, "Callback signing not configured",
      );
    }

    const signature = req.header("x-payment-signature");

    if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) {
      throw new PaymentError(401, "Invalid signature");
    }

    const expected = createHmac("sha256", secret)
      .update(JSON.stringify(req.body))
      .digest();

    const received = Buffer.from(signature, "hex");

    if (!timingSafeEqual(expected, received)) {
      throw new PaymentError(401, "Invalid signature");
    }

    const event = callbackSchema.parse(req.body);

    const lookup = await pool().query(
      `SELECT * FROM payments
       WHERE idempotency_key=$1
       AND purpose='EXAM_FEE'`,
      [event.idempotencyKey],
    );

    const payment = lookup.rows[0];

    if (!payment) {
      throw new PaymentError(404, "Payment not found");
    }

    if (payment.amount_paise !== event.amountPaise) {
      throw new PaymentError(409, "Amount mismatch");
    }

    if (
      payment.gateway_reference &&
      payment.gateway_reference !== event.gatewayReference
    ) {
      throw new PaymentError(409, "Gateway reference mismatch");
    }

    const recorded = await pool().query(
      `INSERT INTO payment_callbacks
       (gateway_event_id,payment_id,payload)
       VALUES ($1,$2,$3::jsonb)
       ON CONFLICT (gateway_event_id) DO NOTHING
       RETURNING id`,
      [
        event.eventId,
        payment.id,
        JSON.stringify(event),
      ],
    );

    const duplicate = recorded.rowCount === 0;

    if (duplicate) {
      const previous = await pool().query(
        `SELECT payment_id,
                payload = $2::jsonb AS same_payload
         FROM payment_callbacks
         WHERE gateway_event_id=$1`,
        [
          event.eventId,
          JSON.stringify(event),
        ],
      );

      if (
        previous.rows[0]?.payment_id !== payment.id ||
        previous.rows[0]?.same_payload !== true
      ) {
        throw new PaymentError(
          409, "Callback event conflict",
        );
      }
    }

    // Reconcile even on duplicate delivery.
    // A previous attempt may have crashed after recording
    // the callback but before confirming the payment.
    const result = await reconcile(payment.id);

    res.status(
      result.status === "CONFIRMED" ? 200 : 202,
    ).json({
      received: true,
      duplicate,
      paymentId: payment.id,
      status: result.status,
    });
  }),
);

paymentRouter.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof PaymentError) {
    res.status(error.status).json({
      error: error.message,
    });
    return;
  }

  if (error instanceof z.ZodError) {
    res.status(400).json({
      error: "VALIDATION_FAILED",
      details: error.issues,
    });
    return;
  }

  console.error("Payment operation failed");
  res.status(500).json({
    error: "PAYMENT_OPERATION_FAILED",
  });
});

