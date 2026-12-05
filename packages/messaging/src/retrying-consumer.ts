import type { ConfirmChannel, ConsumeMessage } from "amqplib";

import { validateEvent } from "@parikshahub/packages-contracts";

import type { EventHandler } from "./consumer.js";

import {
  DEFAULT_RETRY_DELAYS,
  PermanentProcessingError,
  setupRetryQueues,
  scheduleRetry,
} from "./retry.js";

export async function startRetryingConsumer(
  channel: ConfirmChannel,
  queue: string,
  handler: EventHandler,
  delays: readonly number[] = DEFAULT_RETRY_DELAYS,
) {
  await setupRetryQueues(channel, queue, delays);
  await channel.prefetch(10);

  async function processMessage(message: ConsumeMessage): Promise<void> {
    let event;

    try {
      event = validateEvent(JSON.parse(message.content.toString("utf8")));
    } catch {
      channel.nack(message, false, false);
      return;
    }

    try {
      await handler(event);
    } catch (error) {
      if (error instanceof PermanentProcessingError) {
        channel.nack(message, false, false);
        return;
      }

      let scheduled: boolean;

      try {
        scheduled = await scheduleRetry(channel, queue, message, delays);
      } catch {
        channel.nack(message, false, true);
        return;
      }

      if (scheduled) {
        channel.ack(message);
      } else {
        channel.nack(message, false, false);
      }

      return;
    }

    channel.ack(message);
  }

  return channel.consume(
    queue,
    (message) => {
      if (message) {
        void processMessage(message).catch((error: unknown) => {
          console.error("Retry consumer error:", error);
        });
      }
    },
    { noAck: false },
  );
}
