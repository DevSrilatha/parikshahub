import { describe, expect, it } from "vitest";
import request from "supertest";

import { app as gateway } from "../../apps/gateway/src/app.js";

import { app as finance } from "../../services/application-finance/src/app.js";

import { app as exam } from "../../services/exam-operations/src/app.js";

import { app as evaluation } from "../../services/evaluation/src/app.js";

import { app as publication } from "../../services/publication/src/app.js";

import { app as notification } from "../../services/notification/src/app.js";

const services = [
  { name: "gateway", app: gateway },
  { name: "application-finance", app: finance },
  { name: "exam-operations", app: exam },
  { name: "evaluation", app: evaluation },
  { name: "publication", app: publication },
  { name: "notification", app: notification },
];

describe.each(services)("$name API", ({ name, app }) => {
  it("returns a healthy status", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
    expect(response.body.service).toBe(name);
  });

  it("returns a valid health timestamp", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);

    expect(Number.isFinite(Date.parse(response.body.timestamp))).toBe(true);
  });

  it("returns 404 for an unknown endpoint", async () => {
    const response = await request(app).get("/nonexistent-test-endpoint");

    expect(response.status).toBe(404);
  });
});
