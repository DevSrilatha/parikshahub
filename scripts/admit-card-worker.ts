import { config } from "dotenv";
import { setTimeout } from "node:timers/promises";

import {
  claimAdmitCardJob,
  processAdmitCardJob,
  failAdmitCardJob,
} from "../services/exam-operations/src/domain/admit-card-service.js";

config();

async function main() {
  let completed = 0;

  const crashAfter = Number(
    process.env.CRASH_AFTER_COMPLETED ?? "-1",
  );

  console.log("Admit card worker started", {
    crashAfter,
    pid: process.pid,
  });

  while (true) {
    const job = await claimAdmitCardJob();

    if (!job) {
      await setTimeout(1000);
      continue;
    }

    console.log("Processing job:", job.id);

    if (
      process.env.SIMULATE_WORKER_CRASH === "true" ||
      (crashAfter >= 0 && completed >= crashAfter)
    ) {
      console.log("SIMULATED_WORKER_CRASH", {
        completed,
        interruptedJobId: job.id,
        interruptedCardId: job.card_id,
        leaseExpiresAt: job.lease_expires_at,
      });

      process.exit(91);
    }

    try {
      const result = await processAdmitCardJob(
        job.id,
        job.card_id,
        job.claim_token,
      );

      completed++;

      console.log("PASS:", {
        ...result,
        completed,
      });
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : "Unknown error";

      console.error("Job failed:", job.id, message);

      await failAdmitCardJob(
        job.id,
        job.claim_token,
        message,
      );
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
