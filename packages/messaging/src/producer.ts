import { randomUUID } from "node:crypto";
import type { ConfirmChannel, Message } from "amqplib";
import { validateEvent, type EventEnvelope } from "@parikshahub/packages-contracts";

import { EVENT_EXCHANGE } from "./connection.js";

export async function publishEvent(channel: ConfirmChannel, input: EventEnvelope): Promise<void> {
  const event = validateEvent(input);
  const attemptId = randomUUID();

  let returned = false;

  const onReturn = (message: Message) => {
    if (message.properties.headers?.publishAttemptId === attemptId) {
      returned = true;
    }
  };

  channel.on("return", onReturn);

  try {
    await new Promise<void>((resolve, reject) => {
      channel.publish(
        EVENT_EXCHANGE,
        event.eventType,
        Buffer.from(JSON.stringify(event)),
        {
          persistent: true,
          mandatory: true,
          contentType: "application/json",
          messageId: event.eventId,
          correlationId: event.correlationId,
          type: event.eventType,
          headers: {
            publishAttemptId: attemptId,
          },
        },
        (error: Error | null) => {
          if (error) {
            reject(error);
          } else if (returned) {
            reject(new Error("Event could not be routed to a queue"));
          } else {
            resolve();
          }
        },
      );
    });
  } finally {
    channel.removeListener("return", onReturn);
  }
}
