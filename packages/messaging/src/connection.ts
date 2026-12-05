import amqp from "amqplib";
import type { Channel } from "amqplib";

export const EVENT_EXCHANGE = "parikshahub.events";
export const DEAD_LETTER_EXCHANGE = "parikshahub.dead";

export async function connectRabbitMQ(url: string) {
  const connection = await amqp.connect(url);

  connection.on("error", (error: Error) => {
    console.error("RabbitMQ connection error:", error.message);
  });

  return connection;
}

export async function setupExchange(channel: Channel) {
  await channel.assertExchange(EVENT_EXCHANGE, "topic", {
    durable: true,
  });

  await channel.assertExchange(DEAD_LETTER_EXCHANGE, "direct", {
    durable: true,
  });
}

export async function setupQueue(channel: Channel, queue: string, routingKeys: string[]) {
  await setupExchange(channel);

  const deadQueue = `${queue}.dead`;

  await channel.assertQueue(deadQueue, {
    durable: true,
  });

  await channel.bindQueue(deadQueue, DEAD_LETTER_EXCHANGE, deadQueue);

  await channel.assertQueue(queue, {
    durable: true,
    deadLetterExchange: DEAD_LETTER_EXCHANGE,
    deadLetterRoutingKey: deadQueue,
  });

  for (const key of routingKeys) {
    await channel.bindQueue(queue, EVENT_EXCHANGE, key);
  }
}
