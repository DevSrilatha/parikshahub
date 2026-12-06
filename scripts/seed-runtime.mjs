import { setTimeout } from "node:timers/promises";
import { spawn } from "node:child_process";
import process from "node:process";
import console from "node:console";

/* global fetch, AbortSignal */

const services = [
  "http://gateway:3000/health",
  "http://application-finance:3001/health",
];

async function waitFor(url) {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(3000),
      });

      if (response.ok) {
        console.log(`READY: ${url}`);
        return;
      }
    } catch {
      // Service is still starting.
    }

    await setTimeout(2000);
  }

  throw new Error(`Service unavailable: ${url}`);
}

async function main() {
  for (const url of services) {
    await waitFor(url);
  }

  await new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "scripts/seed-demo.ts"],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          DEMO_API_URL: "http://gateway:3000/api",
        },
      },
    );

    child.once("error", reject);

    child.once("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Demo seed exited: ${code}`));
    });
  });

  console.log("AUTOMATIC DEMO SEED: PASS");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
