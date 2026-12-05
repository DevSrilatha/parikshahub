import { randomUUID } from "node:crypto";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { ConfirmChannel } from "amqplib";

import {
  connectRabbitMQ,
  setupQueue,
  publishEvent,
  startConsumer,
} from "../../packages/messaging/src/index.js";

import { createEvent } from "../../packages/contracts/src/index.js";

const url = process.env.RABBITMQ_URL ?? "amqp://parikshahub:local_dev_only@localhost:5672";

const queue = `integration.test.${randomUUID()}`;

let connection: Awaited<ReturnType<typeof connectRabbitMQ>>;
let channel: ConfirmChannel;

describe("RabbitMQ integration", () => {
  beforeAll(async () => {
    connection = await connectRabbitMQ(url);
    channel = await connection.createConfirmChannel();

    await setupQueue(channel, queue, [queue]);
  });

  afterAll(async () => {
    try {
      if (channel) {
        await channel.deleteQueue(queue);
        await channel.deleteQueue(`${queue}.dead`);
        await channel.close();
      }
    } finally {
      if (connection) {
        await connection.close();
      }
    }
  });

  it("publishes and consumes an event", async () => {
    const event = createEvent({
      eventType: queue,
      source: "integration-test",
      payload: { message: "working" },
    });

    await publishEvent(channel, event);

    const message = await channel.get(queue, {
      noAck: false,
    });

    expect(message).not.toBe(false);

    if (message) {
      expect(JSON.parse(message.content.toString())).toMatchObject({
        eventId: event.eventId,
        correlationId: event.correlationId,
      });

      channel.ack(message);
    }
  });

  it("rejects unroutable events", async () => {
    const event = createEvent({
      eventType: `unroutable.${randomUUID()}`,
      source: "integration-test",
      payload: {},
    });

    await expect(publishEvent(channel, event)).rejects.toThrow();
  });

  it("routes failed messages to the dead-letter queue", async () => {
    const event = createEvent({
      eventType: queue,
      source: "integration-test",
      payload: { shouldFail: true },
    });

    const consumer = await startConsumer(
      channel,
      queue,
      async () => {
        throw new Error("Simulated processing failure");
      },
      1,
    );

    try {
      await publishEvent(channel, event);

      let received = false;

      for (let attempt = 0; attempt < 50; attempt++) {
        const message = await channel.get(`${queue}.dead`, { noAck: false });

        if (message) {
          expect(JSON.parse(message.content.toString())).toMatchObject({
            eventId: event.eventId,
          });

          channel.ack(message);
          received = true;
          break;
        }

        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      expect(received).toBe(true);
    } finally {
      await channel.cancel(consumer.consumerTag);
    }
  }, 10000);

  it("rejects invalid event identifiers", async () => {
    const event = createEvent({
      eventType: queue,
      source: "integration-test",
      payload: {},
    });

    await expect(
      publishEvent(channel, {
        ...event,
        eventId: "invalid",
      }),
    ).rejects.toThrow();
  });
});
