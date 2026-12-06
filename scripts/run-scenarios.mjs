/* global process, console */
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { resolve } from "node:path";

const scenarios = [
  ["1", "Payment failure recovery", "scenario:1"],
  ["2", "Deterministic allocation", "scenario:2"],
  ["4", "Bulk worker crash recovery", "scenario:4"],
  ["7", "Resumable uploads", "scenario:7"],
  ["10", "Revised key rescoring", "scenario:10"],
  ["10:publication", "Final-key publication", "scenario:10:publication"],
];

const selected = process.argv.slice(2);

const results = [];

function run(script) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("npm", ["run", script], {
      shell: process.platform === "win32",
      stdio: "inherit",
      env: {
        ...process.env,
        NODE_OPTIONS: "--max-old-space-size=4096",
      },
    });

    child.once("error", reject);

    child.once("exit", (code) => {
      resolvePromise(code);
    });
  });
}

async function main() {
  console.log("=== PARIKSHAHUB SCENARIO RUNNER ===");

  for (const [id, name, script] of scenarios) {
    if (
      selected.length &&
      !selected.includes(id)
    ) {
      continue;
    }

    console.log(`\n=== Scenario ${id}: ${name} ===`);

    const start = performance.now();

    let status = "FAIL";
    let errorMessage;

    try {
      const code = await run(script);

      status = code === 0 ? "PASS" : "FAIL";

      if (code !== 0) {
        errorMessage = `Exit code: ${code}`;
      }
    } catch (error) {
      errorMessage = error.message;
    }

    results.push({
      scenario: id,
      name,
      status,
      durationSeconds: Number(
        ((performance.now() - start) / 1000)
          .toFixed(2),
      ),
      ...(errorMessage
        ? { error: errorMessage }
        : {}),
    });
  }

  if (results.length === 0) {
    throw new Error("No matching scenarios");
  }

  const passed = results.filter(
    (r) => r.status === "PASS",
  ).length;

  const failed = results.length - passed;

  const report = {
    generatedAt: new Date().toISOString(),
    executed: results.length,
    passed,
    failed,
    results,
  };

  const directory = resolve("generated/reports");

  await mkdir(directory, { recursive: true });

  await writeFile(
    resolve(directory, "scenario-report.json"),
    JSON.stringify(report, null, 2),
  );

  console.log("\n=== FINAL SCENARIO REPORT ===");

  console.table(results);

  console.log({
    passed,
    failed,
    total: results.length,
  });

  console.log(
    "Report: generated/reports/scenario-report.json",
  );

  process.exitCode = failed > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
