import { spawn } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import process from "node:process";
import console from "node:console";

let stopping = false;
let activeChild = null;

process.on("SIGTERM", () => {
  stopping = true;
  activeChild?.kill();
});

process.on("SIGINT", () => {
  stopping = true;
  activeChild?.kill();
});

function syncEligibility() {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "scripts/sync-eligibility.ts"],
      {
        stdio: "inherit",
        env: process.env,
      },
    );

    activeChild = child;

    child.once("error", (error) => {
      console.error(error);
      resolve(false);
    });

    child.once("exit", (code) => {
      activeChild = null;
      resolve(code === 0);
    });
  });
}

async function main() {
  console.log("Eligibility event processor started");

  while (!stopping) {
    const success = await syncEligibility();

    if (!stopping) {
      await setTimeout(success ? 3000 : 5000);
    }
  }

  console.log("Eligibility event processor stopped");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
