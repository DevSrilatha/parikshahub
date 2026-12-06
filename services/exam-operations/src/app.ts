import { examAdminRouter } from "./routes/admin.js";
import { admitCardRouter } from "./routes/admit-card.js";
import { allocationRouter } from "./routes/allocation.js";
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
    service: "exam-operations",
    timestamp: new Date().toISOString(),
  });
});

app.get("/", (_req, res) => {
  res.json({
    service: "exam-operations",
    version: "1.0.0",
  });
});

app.use("/api", allocationRouter);

app.use("/api", admitCardRouter);

app.use("/api", examAdminRouter);

