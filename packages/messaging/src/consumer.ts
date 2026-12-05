import type { Channel, ConsumeMessage } from "amqplib";
import { validateEvent, type EventEnvelope } from "@parikshahub/packages-contracts";

export type EventHandler = (event: EventEnvelope) => Promise<void>;

export async function startConsumer(
  channel: Channel,
  queue: string,
  handler: EventHandler,
  prefetch = 10,
) {
  await channel.prefetch(prefetch);

  async function processMessage(message: ConsumeMessage) {
    try {
      const input: unknown = JSON.parse(message.content.toString("utf8"));

      const event = validateEvent(input);

      await handler(event);
    } catch {
      channel.nack(message, false, false);
      return;
    }

    channel.ack(message);
  }

  return channel.consume(
    queue,
    (message) => {
      if (message) {
        void processMessage(message).catch((error: Error) => {
          console.error("Consumer channel error:", error.message);
        });
      }
    },
    { noAck: false },
  );
}
