/* global fetch, AbortSignal */
import { spawn } from "node:child_process";
import { mkdirSync, openSync, closeSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
import process from "node:process";
import console from "node:console";

const root = fileURLToPath(new URL("../", import.meta.url));
const logDir = resolve(root, "generated", "logs");

mkdirSync(logDir, { recursive: true });

const children = [];
const windows = process.platform === "win32";

const environment = {
  ...process.env,
  ADMIT_CARD_DIRECTORY: resolve(
    root, "generated", "admit-cards",
  ),
  SCAN_STORAGE_DIRECTORY: resolve(
    root, "generated", "scans",
  ),
};

function run(command, args) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: "inherit",
      shell: false,
      env: environment,
    });

    child.on("error", reject);

    child.on("exit", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`${command} exited: ${code}`));
    });
  });
}

function launch(name, args) {
  const log = resolve(logDir, `${name}.log`);
  const fd = openSync(log, "a");

  const child = spawn(process.execPath, [process.env.npm_execpath, ...args], {
    cwd: root,
    shell: false,
    env: environment,
    stdio: ["ignore", fd, fd],
  });

  closeSync(fd);

  children.push(child);

  child.on("error", (error) => {
    console.error(`ERROR: ${name}`, error.message);
  });

  child.on("exit", (code) => {
    if (!stopping) {
      console.error(
        `${name} exited with code ${code}. See ${log}`,
      );
    }
  });

  console.log(`STARTED: ${name}`);
}

async function reachable(url) {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(2000),
    });

    return response.ok;
  } catch {
    return false;
  }
}

async function waitFor(name, url) {
  for (let attempt = 0; attempt < 40; attempt++) {
    if (await reachable(url)) {
      console.log(`READY: ${name}`);
      return true;
    }

    await setTimeout(1000);
  }

  console.error(`UNAVAILABLE: ${name}`);
  return false;
}

let stopping = false;

async function shutdown() {
  if (stopping) return;
  stopping = true;

  console.log("\nStopping managed application processes...");

  for (const child of [...children].reverse()) {
    if (!child.pid || child.exitCode !== null) continue;

    if (windows) {
      try {
        await run(resolve(process.env.SystemRoot ?? "C:/Windows", "System32", "taskkill.exe"), [
          "/PID", String(child.pid), "/T", "/F",
        ]);
      } catch {
        child.kill();
      }
    } else {
      child.kill("SIGTERM");
    }
  }

  console.log("Docker infrastructure remains running.");
}

process.on("SIGINT", () => {
  void shutdown().then(() => process.exit(0));
});

process.on("SIGTERM", () => {
  void shutdown().then(() => process.exit(0));
});

const services = [
  ["finance", 3001, ["run", "dev", "-w",
    "services/application-finance"]],
  ["exam", 3002, ["run", "dev", "-w",
    "services/exam-operations"]],
  ["evaluation", 3003, ["run", "dev", "-w",
    "services/evaluation"]],
  ["publication", 3004, ["run", "dev", "-w",
    "services/publication"]],
  ["notification", 3005, ["run", "dev", "-w",
    "services/notification"]],
  ["gateway", 3000, ["run", "dev", "-w",
    "apps/gateway"]],
];

const simulators = [
  ["payment", 4001, ["run", "sim:payment"]],
  ["sms", 4002, ["run", "sim:sms"]],
  ["whatsapp", 4003, ["run", "sim:whatsapp"]],
];

async function ensureService(name, port, args) {
  const url = `http://127.0.0.1:${port}/health`;

  if (await reachable(url)) {
    console.log(`REUSED: ${name}`);
    return true;
  }

  launch(name, args);
  return waitFor(name, url);
}

async function main() {
  console.log("=== PARIKSHAHUB STARTUP ===");

  await run("docker", ["compose", "up", "-d", "--wait"]);

  const checks = [];

  for (const [name, port, args] of simulators) {
    checks.push(await ensureService(name, port, args));
  }

  for (const [name, port, args] of services) {
    checks.push(await ensureService(name, port, args));
  }

  if (checks.every(Boolean)) {
    launch("admit-card-worker", [
      "run", "worker:admit-card",
    ]);

    launch("notification-worker", [
      "run", "worker:notification",
    ]);
  } else {
    console.error(
      "Workers not started: required services unavailable.",
    );
  }

  const webUrl = "http://127.0.0.1:5173";

  if (!(await reachable(webUrl))) {
    launch("web", [
      "run", "dev", "-w", "apps/web",
      "--", "--host", "0.0.0.0",
    ]);
  } else {
    console.log("REUSED: web");
  }

  checks.push(await waitFor("web", webUrl));

  console.log("\n=== STARTUP REPORT ===");

  console.log(
    checks.every(Boolean)
      ? "All HTTP service checks passed."
      : "Some services failed. Review logs.",
  );

  console.log("Candidate: http://localhost:5173");
  console.log("Admin: http://localhost:5173/admin");
  console.log("Scanning hub: http://localhost:5173/hub");
  console.log("Gateway: http://localhost:3000/health");
  console.log(`Logs: ${logDir}`);
  console.log("Press Ctrl+C to stop managed processes.");

  while (!stopping) {
    await setTimeout(1000);
  }
}

main().catch(async (error) => {
  console.error("Startup failed:", error);
  await shutdown();
  process.exitCode = 1;
});



