import { describe, expect, it } from "vitest";

import {
  businessEventSchemas,
  isBusinessEventType,
  validateBusinessPayload,
} from "../../packages/contracts/src/business-events.js";

import { QUEUE_DEFINITIONS, resolveRoutingKey } from "../../packages/messaging/src/topology.js";

describe("Business event contracts", () => {
  it("defines 28 business events", () => {
    expect(Object.keys(businessEventSchemas)).toHaveLength(28);
  });

  it("recognises supported events", () => {
    expect(isBusinessEventType("payment.confirmed")).toBe(true);
  });

  it("rejects unsupported events", () => {
    expect(isBusinessEventType("unknown.event")).toBe(false);
  });

  it("rejects invalid event payloads", () => {
    expect(() => validateBusinessPayload("payment.confirmed", {})).toThrow();
  });
});

describe("RabbitMQ routing", () => {
  it("routes urgent cards independently", () => {
    expect(
      resolveRoutingKey("admit_card.requested", {
        priority: "URGENT",
      }),
    ).toBe("admit_card.requested.urgent");
  });

  it("routes bulk cards independently", () => {
    expect(
      resolveRoutingKey("admit_card.requested", {
        priority: "BULK",
      }),
    ).toBe("admit_card.requested.bulk");
  });

  it("rejects invalid admit card priorities", () => {
    expect(() =>
      resolveRoutingKey("admit_card.requested", {
        priority: "INVALID",
      }),
    ).toThrow();
  });

  it("routes SMS notifications", () => {
    expect(
      resolveRoutingKey("notification.requested", {
        channel: "SMS",
      }),
    ).toBe("notification.requested.sms");
  });

  it("routes WhatsApp notifications", () => {
    expect(
      resolveRoutingKey("notification.requested", {
        channel: "WHATSAPP",
      }),
    ).toBe("notification.requested.whatsapp");
  });

  it("routes department webhooks", () => {
    expect(
      resolveRoutingKey("notification.requested", {
        channel: "WEBHOOK",
      }),
    ).toBe("notification.requested.webhook");
  });

  it("preserves ordinary event routing keys", () => {
    expect(resolveRoutingKey("application.eligible", {})).toBe("application.eligible");
  });

  it("defines unique queue names", () => {
    const names = QUEUE_DEFINITIONS.map((queue) => queue.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("binds urgent and bulk jobs to separate queues", () => {
    const urgent = QUEUE_DEFINITIONS.find((queue) => queue.name === "worker.admit-card.urgent");

    expect(urgent?.routingKeys).toEqual(["admit_card.requested.urgent"]);
  });
});
