import console from "node:console";
import { URL } from "node:url";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";

const file = ".payment-simulator-state.json";

const payments = new Map(existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : []);

function persist() {
  writeFileSync(`${file}.tmp`, JSON.stringify([...payments]));

  renameSync(`${file}.tmp`, file);
}

function respond(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json",
  });

  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");

    if (url.pathname === "/health") {
      return respond(res, 200, { status: "ok" });
    }

    if (req.method === "POST" && url.pathname === "/payments") {
      let raw = "";

      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 10000) {
          return respond(res, 413, {
            error: "Payload too large",
          });
        }
      }

      const body = JSON.parse(raw);

      if (typeof body.idempotencyKey !== "string" || body.amountPaise !== 50000) {
        return respond(res, 400, {
          error: "Invalid payment",
        });
      }

      const existing = payments.get(body.idempotencyKey);

      if (existing) {
        return respond(res, 200, existing);
      }

      const payment = {
        idempotencyKey: body.idempotencyKey,
        gatewayReference: randomUUID(),
        amountPaise: body.amountPaise,
        status: "CONFIRMED",
      };

      payments.set(body.idempotencyKey, payment);

      try {
        persist();
      } catch (error) {
        payments.delete(body.idempotencyKey);
        throw error;
      }

      if (body.simulateTimeout === true) {
        return respond(res, 504, {
          error: "Gateway timeout",
        });
      }

      return respond(res, 200, payment);
    }

    if (req.method === "GET" && url.pathname === "/payments/status") {
      const key = url.searchParams.get("key");
      const payment = payments.get(key);

      if (!payment) {
        return respond(res, 404, {
          status: "NOT_FOUND",
        });
      }

      return respond(res, 200, payment);
    }

    return respond(res, 404, {
      error: "Not found",
    });
  } catch {
    return respond(res, 500, {
      error: "Simulator failure",
    });
  }
});

server.listen(4001, "127.0.0.1", () => {
  console.log("Payment simulator running on port 4001");
});
