import { randomUUID } from "node:crypto";
import { describe, expect, it, beforeAll, afterAll } from "vitest";

import type { ConfirmChannel } from "amqplib";

import {
  connectRabbitMQ,
  setupQueue,
  publishEvent,
  startRetryingConsumer,
  PermanentProcessingError,
} from "../../packages/messaging/src/index.js";

import { createEvent } from "../../packages/contracts/src/index.js";

const url = process.env.RABBITMQ_URL ?? "amqp://parikshahub:local_dev_only@localhost:5672";

const delays = [100, 200, 300];

let connection: Awaited<ReturnType<typeof connectRabbitMQ>>;
let channel: ConfirmChannel;

const queues: string[] = [];

async function createTestQueue() {
  const queue = `retry.test.${randomUUID()}`;
  queues.push(queue);
  await setupQueue(channel, queue, [queue]);
  return queue;
}

async function waitUntil(predicate: () => boolean, timeout = 5000) {
  const deadline = Date.now() + timeout;

  while (!predicate()) {
    if (Date.now() >= deadline) {
      throw new Error("Condition timed out");
    }

    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function readDeadLetter(queue: string) {
  const deadline = Date.now() + 5000;

  while (Date.now() < deadline) {
    const message = await channel.get(`${queue}.dead`, { noAck: false });

    if (message) {
      channel.ack(message);
      return JSON.parse(message.content.toString("utf8"));
    }

    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  throw new Error("Dead-letter message not received");
}

describe("RabbitMQ retry integration", () => {
  beforeAll(async () => {
    connection = await connectRabbitMQ(url);
    channel = await connection.createConfirmChannel();
  });

  afterAll(async () => {
    try {
      if (channel) {
        for (const queue of queues) {
          for (let i = 1; i <= delays.length; i++) {
            await channel.deleteQueue(`${queue}.retry.${i}`);
          }

          await channel.deleteQueue(queue);
          await channel.deleteQueue(`${queue}.dead`);
        }

        await channel.close();
      }
    } finally {
      if (connection) {
        await connection.close();
      }
    }
  });

  it("recovers from a temporary failure", async () => {
    const queue = await createTestQueue();
    let attempts = 0;
    let completed = false;

    const consumer = await startRetryingConsumer(
      channel,
      queue,
      async () => {
        attempts++;

        if (attempts < 3) {
          throw new Error("Temporary failure");
        }

        completed = true;
      },
      delays,
    );

    try {
      await publishEvent(
        channel,
        createEvent({
          eventType: queue,
          source: "retry-test",
          payload: {},
        }),
      );

      await waitUntil(() => completed);

      expect(attempts).toBe(3);
    } finally {
      await channel.cancel(consumer.consumerTag);
    }
  }, 10000);

  it("dead-letters after exhausting retries", async () => {
    const queue = await createTestQueue();
    let attempts = 0;

    const consumer = await startRetryingConsumer(
      channel,
      queue,
      async () => {
        attempts++;
        throw new Error("Repeated failure");
      },
      delays,
    );

    try {
      const event = createEvent({
        eventType: queue,
        source: "retry-test",
        payload: {},
      });

      await publishEvent(channel, event);

      const deadEvent = await readDeadLetter(queue);

      expect(deadEvent.eventId).toBe(event.eventId);
      expect(attempts).toBe(4);
    } finally {
      await channel.cancel(consumer.consumerTag);
    }
  }, 10000);

  it("does not retry permanent failures", async () => {
    const queue = await createTestQueue();
    let attempts = 0;

    const consumer = await startRetryingConsumer(
      channel,
      queue,
      async () => {
        attempts++;
        throw new PermanentProcessingError("Permanent failure");
      },
      delays,
    );

    try {
      const event = createEvent({
        eventType: queue,
        source: "retry-test",
        payload: {},
      });

      await publishEvent(channel, event);

      const deadEvent = await readDeadLetter(queue);

      expect(deadEvent.eventId).toBe(event.eventId);
      expect(attempts).toBe(1);
    } finally {
      await channel.cancel(consumer.consumerTag);
    }
  }, 10000);
});
