import process from "node:process";
import http from "node:http";
import console from "node:console";
import { randomUUID } from "node:crypto";

const deliveries = new Map();

http
  .createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");

    if (req.method === "GET" && req.url === "/health") {
      return res.end(JSON.stringify({ status: "ok" }));
    }

    if (req.method !== "POST" || req.url !== "/send") {
      res.statusCode = 404;
      return res.end("{}");
    }

    try {
      let raw = "";

      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 10000) {
          res.statusCode = 413;
          return res.end("{}");
        }
      }

      const data = JSON.parse(raw);

      if (!data.idempotencyKey || !data.recipient) {
        res.statusCode = 400;
        return res.end("{}");
      }

      let delivery = deliveries.get(data.idempotencyKey);

      if (!delivery) {
        delivery = {
          reference: randomUUID(),
          status: data.simulateDrop || Math.random() < 0.02 ? "ACCEPTED" : "DELIVERED",
        };

        deliveries.set(data.idempotencyKey, delivery);
      }

      res.end(JSON.stringify(delivery));
    } catch {
      res.statusCode = 500;
      res.end("{}");
    }
  })
  .listen(4002, (process.env.SIMULATOR_HOST ?? "127.0.0.1"), () => {
    console.log("SMS simulator running on port 4002");
  });


