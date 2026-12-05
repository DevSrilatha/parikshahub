import { paymentRouter } from "./routes/payment.js";
import { financeRouter } from "./routes/finance.js";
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
    service: "application-finance",
    timestamp: new Date().toISOString(),
  });
});

app.get("/", (_req, res) => {
  res.json({
    service: "application-finance",
    version: "1.0.0",
  });
});

app.use("/api", financeRouter);

app.use("/api", paymentRouter);
