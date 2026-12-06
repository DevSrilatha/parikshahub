import { proxyRouter } from "./routes/proxy.js";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { pinoHttp } from "pino-http";

export const app = express();

app.use(helmet());
app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json({ limit: "6mb" }));
app.use(pinoHttp());

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "gateway",
    timestamp: new Date().toISOString(),
  });
});

app.get("/", (_req, res) => {
  res.json({
    service: "gateway",
    version: "1.0.0",
  });
});

app.use("/api", proxyRouter);

