import { Router } from "express";
import type { Request, Response } from "express";
import { request } from "node:http";

export const proxyRouter = Router();

function proxy(
  environmentKey: string,
  fallback: string,
) {
  return (req: Request, res: Response): void => {
    const target = new URL(
      req.originalUrl,
      process.env[environmentKey] ?? fallback,
    );

    const headers = { ...req.headers };

    delete headers.host;
    delete headers.connection;
    delete headers["content-length"];
    delete headers["transfer-encoding"];

    const hasBody = !["GET", "HEAD"].includes(req.method);

    const body = hasBody && req.body !== undefined
      ? JSON.stringify(req.body)
      : undefined;

    if (body !== undefined) {
      headers["content-type"] = "application/json";
      headers["content-length"] =
        String(Buffer.byteLength(body));
    }

    const upstream = request(
      target,
      {
        method: req.method,
        headers,
        timeout: 30000,
      },
      (response) => {
        res.status(response.statusCode ?? 502);

        for (const name of [
          "content-type",
          "content-disposition",
          "content-length",
          "cache-control",
        ]) {
          const value = response.headers[name];

          if (value !== undefined) {
            res.setHeader(name, value);
          }
        }

        response.pipe(res);
      },
    );

    upstream.on("timeout", () => {
      upstream.destroy(new Error("Upstream timeout"));
    });

    upstream.on("error", () => {
      if (!res.headersSent) {
        res.status(502).json({
          error: "BACKEND_SERVICE_UNAVAILABLE",
        });
      } else {
        res.destroy();
      }
    });

    upstream.end(body);
  };
}

const finance = proxy(
  "APPLICATION_FINANCE_URL",
  "http://127.0.0.1:3001",
);

const exam = proxy(
  "EXAM_OPERATIONS_URL",
  "http://127.0.0.1:3002",
);

const evaluation = proxy(
  "EVALUATION_URL",
  "http://127.0.0.1:3003",
);

const publication = proxy(
  "PUBLICATION_URL",
  "http://127.0.0.1:3004",
);

proxyRouter.use("/auth", finance);
proxyRouter.use("/applications", finance);
proxyRouter.use("/payments", finance);
proxyRouter.use("/admit-cards", exam);
proxyRouter.use("/allocation", exam);
proxyRouter.use("/uploads", evaluation);
proxyRouter.use("/results", publication);

const notification = proxy(
  "NOTIFICATION_URL",
  "http://127.0.0.1:3005",
);

proxyRouter.use("/admin/admit-cards", exam);
proxyRouter.use("/admin/scoring", evaluation);
proxyRouter.use("/admin/notifications", notification);

proxyRouter.use("/admin/answer-keys", evaluation);

proxyRouter.use("/admin/publication", publication);
