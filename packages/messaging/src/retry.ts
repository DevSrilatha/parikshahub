import type { Channel, ConfirmChannel, ConsumeMessage } from "amqplib";

export const DEFAULT_RETRY_DELAYS = [5000, 15000, 60000] as const;

export class PermanentProcessingError extends Error {}

export function getRetryCount(message: ConsumeMessage): number {
  const value = message.properties.headers?.["x-retry-count"];

  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export async function setupRetryQueues(
  channel: Channel,
  queue: string,
  delays: readonly number[] = DEFAULT_RETRY_DELAYS,
): Promise<void> {
  for (const [index, delay] of delays.entries()) {
    if (!Number.isSafeInteger(delay) || delay <= 0) {
      throw new Error("Invalid retry delay");
    }

    await channel.assertQueue(`${queue}.retry.${index + 1}`, {
      durable: true,
      messageTtl: delay,
      deadLetterExchange: "",
      deadLetterRoutingKey: queue,
    });
  }
}

export async function scheduleRetry(
  channel: ConfirmChannel,
  queue: string,
  message: ConsumeMessage,
  delays: readonly number[] = DEFAULT_RETRY_DELAYS,
): Promise<boolean> {
  const count = getRetryCount(message);

  if (count >= delays.length) {
    return false;
  }

  const retryQueue = `${queue}.retry.${count + 1}`;

  await new Promise<void>((resolve, reject) => {
    channel.sendToQueue(
      retryQueue,
      message.content,
      {
        persistent: true,
        contentType: message.properties.contentType,
        messageId: message.properties.messageId,
        correlationId: message.properties.correlationId,
        type: message.properties.type,
        headers: {
          ...message.properties.headers,
          "x-retry-count": count + 1,
        },
      },
      (error: Error | null) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      },
    );
  });

  return true;
}
