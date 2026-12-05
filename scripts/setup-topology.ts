import amqp from "amqplib";
import { config } from "dotenv";

import {
  EVENT_EXCHANGE,
  DEAD_EXCHANGE,
  QUEUE_DEFINITIONS,
} from "../packages/messaging/src/topology.js";

config();

async function main() {
  const url = process.env.RABBITMQ_URL;

  if (!url) {
    throw new Error("Missing RABBITMQ_URL");
  }

  const connection = await amqp.connect(url);

  try {
    const channel = await connection.createChannel();

    try {
      await channel.assertExchange(EVENT_EXCHANGE, "topic", { durable: true });

      await channel.assertExchange(DEAD_EXCHANGE, "direct", { durable: true });

      for (const queue of QUEUE_DEFINITIONS) {
        const deadQueue = `${queue.name}.dead`;

        await channel.assertQueue(deadQueue, {
          durable: true,
        });

        await channel.bindQueue(deadQueue, DEAD_EXCHANGE, queue.name);

        await channel.assertQueue(queue.name, {
          durable: true,
          deadLetterExchange: DEAD_EXCHANGE,
          deadLetterRoutingKey: queue.name,
        });

        for (const routingKey of queue.routingKeys) {
          await channel.bindQueue(queue.name, EVENT_EXCHANGE, routingKey);
        }

        for (const delay of [5000, 15000, 60000]) {
          const retryQueue = `${queue.name}.retry.${delay}`;

          await channel.assertQueue(retryQueue, {
            durable: true,
            messageTtl: delay,
            deadLetterExchange: "",
            deadLetterRoutingKey: queue.name,
          });
        }

        console.log(`PASS: ${queue.name}`);
      }
    } finally {
      await channel.close();
    }
  } finally {
    await connection.close();
  }

  console.log("RabbitMQ business topology provisioned.");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
