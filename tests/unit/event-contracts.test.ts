import { describe, expect, it } from "vitest";
import { createEvent, validateEvent } from "../../packages/contracts/src/index.js";

describe("Event contracts", () => {
  it("creates a valid event", () => {
    const event = createEvent({
      eventType: "Infrastructure.Test",
      source: "test-service",
      payload: { message: "working" },
    });

    expect(validateEvent(event)).toEqual(event);
    expect(event.schemaVersion).toBe(1);
  });

  it("generates unique event IDs", () => {
    const options = {
      eventType: "Infrastructure.Test",
      source: "test-service",
      payload: {},
    };

    expect(createEvent(options).eventId).not.toBe(createEvent(options).eventId);
  });

  it("rejects invalid events", () => {
    expect(() => validateEvent({})).toThrow();
  });

  it("supports injected timestamps", () => {
    const occurredAt = "2026-01-01T00:00:00.000Z";

    const event = createEvent({
      eventType: "Infrastructure.Test",
      source: "test-service",
      occurredAt,
      payload: {},
    });

    expect(event.occurredAt).toBe(occurredAt);
  });

  it("preserves correlation and causation IDs", () => {
    const parent = createEvent({
      eventType: "Infrastructure.Parent",
      source: "test-service",
      payload: {},
    });

    const child = createEvent({
      eventType: "Infrastructure.Child",
      source: "test-service",
      correlationId: parent.correlationId,
      causationId: parent.eventId,
      payload: {},
    });

    expect(child.correlationId).toBe(parent.correlationId);
    expect(child.causationId).toBe(parent.eventId);
  });
});
