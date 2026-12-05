import { config } from "dotenv";
import { setTimeout } from "node:timers/promises";

import {
  claimAdmitCardJob,
  processAdmitCardJob,
  failAdmitCardJob,
} from "../services/exam-operations/src/domain/admit-card-service.js";

config();

async function main() {
  console.log("Admit card worker started");

  while (true) {
    const job = await claimAdmitCardJob();

    if (!job) {
      await setTimeout(1000);
      continue;
    }

    console.log("Processing job:", job.id);

    if (process.env.SIMULATE_WORKER_CRASH === "true") {
      console.log("Simulating worker termination");
      process.exit(1);
    }

    try {
      const result = await processAdmitCardJob(job.id, job.card_id, job.claim_token);

      console.log("PASS:", result);
    } catch (error) {
      await failAdmitCardJob(
        job.id,
        job.claim_token,
        error instanceof Error ? error.message : "Unknown error",
      );
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
