import { describe, expect, it } from "vitest";

import {
  processIdempotently,
  type TransactionManager,
  type DeduplicationRepository,
} from "../../packages/messaging/src/index.js";

import { createEvent } from "../../packages/contracts/src/index.js";

function createTestStore() {
  let committed = new Set<string>();

  const manager: TransactionManager<Set<string>> = {
    async run(operation) {
      const transaction = new Set(committed);

      const result = await operation(transaction);

      committed = transaction;

      return result;
    },
  };

  const repository: DeduplicationRepository<Set<string>> = {
    async tryRegister(transaction, consumerName, eventId) {
      const key = `${consumerName}:${eventId}`;

      if (transaction.has(key)) {
        return false;
      }

      transaction.add(key);
      return true;
    },
  };

  return { manager, repository };
}

function testEvent() {
  return createEvent({
    eventType: "Infrastructure.Test",
    source: "deduplication-test",
    payload: {},
  });
}

describe("Consumer deduplication", () => {
  it("processes a new event", async () => {
    const { manager, repository } = createTestStore();

    const result = await processIdempotently(
      manager,
      repository,
      "evaluation",
      testEvent(),
      async () => {},
    );

    expect(result).toBe("processed");
  });

  it("skips duplicate events", async () => {
    const { manager, repository } = createTestStore();
    const event = testEvent();

    let processed = 0;

    const handler = async () => {
      processed++;
    };

    await processIdempotently(manager, repository, "evaluation", event, handler);

    const result = await processIdempotently(manager, repository, "evaluation", event, handler);

    expect(result).toBe("duplicate");
    expect(processed).toBe(1);
  });

  it("allows different consumers to process the same event", async () => {
    const { manager, repository } = createTestStore();
    const event = testEvent();

    let processed = 0;

    const handler = async () => {
      processed++;
    };

    await processIdempotently(manager, repository, "evaluation", event, handler);

    await processIdempotently(manager, repository, "notification", event, handler);

    expect(processed).toBe(2);
  });

  it("allows retry after transaction failure", async () => {
    const { manager, repository } = createTestStore();
    const event = testEvent();

    await expect(
      processIdempotently(manager, repository, "evaluation", event, async () => {
        throw new Error("Processing failed");
      }),
    ).rejects.toThrow("Processing failed");

    const result = await processIdempotently(
      manager,
      repository,
      "evaluation",
      event,
      async () => {},
    );

    expect(result).toBe("processed");
  });

  it("processes distinct events independently", async () => {
    const { manager, repository } = createTestStore();

    let processed = 0;

    const handler = async () => {
      processed++;
    };

    await processIdempotently(manager, repository, "evaluation", testEvent(), handler);

    await processIdempotently(manager, repository, "evaluation", testEvent(), handler);

    expect(processed).toBe(2);
  });
});
