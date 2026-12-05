import { describe, expect, it } from "vitest";

import {
  createLogger,
  createCorrelationId,
  runWithCorrelationId,
  getCorrelationId,
} from "../../packages/logger/src/index.js";

describe("Logging and correlation", () => {
  it("creates a structured logger", () => {
    const logger = createLogger("evaluation");

    expect(typeof logger.info).toBe("function");
    expect(typeof logger.error).toBe("function");
  });

  it("generates unique correlation IDs", () => {
    expect(createCorrelationId()).not.toBe(createCorrelationId());
  });

  it("preserves correlation context", () => {
    const id = createCorrelationId();

    runWithCorrelationId(id, () => {
      expect(getCorrelationId()).toBe(id);
    });
  });

  it("preserves context across asynchronous operations", async () => {
    const id = createCorrelationId();

    await runWithCorrelationId(id, async () => {
      await Promise.resolve();

      expect(getCorrelationId()).toBe(id);
    });
  });

  it("isolates concurrent request contexts", async () => {
    const ids = [createCorrelationId(), createCorrelationId()];

    const results = await Promise.all(
      ids.map((id) =>
        runWithCorrelationId(id, async () => {
          await Promise.resolve();
          return getCorrelationId();
        }),
      ),
    );

    expect(results).toEqual(ids);
  });

  it("clears context outside a request", () => {
    runWithCorrelationId(createCorrelationId(), () => {
      expect(getCorrelationId()).toBeDefined();
    });

    expect(getCorrelationId()).toBeUndefined();
  });
});
