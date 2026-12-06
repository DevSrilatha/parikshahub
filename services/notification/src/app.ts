import { notificationAdminRouter } from "./routes/admin.js";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { pinoHttp } from "pino-http";

export const app = express();

app.use(helmet());
app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json());
app.use(pinoHttp());

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "notification",
    timestamp: new Date().toISOString(),
  });
});

app.get("/", (_req, res) => {
  res.json({
    service: "notification",
    version: "1.0.0",
  });
});

app.use("/api", notificationAdminRouter);

