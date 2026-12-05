export interface QueueDefinition {
  name: string;
  routingKeys: readonly string[];
  prefetch: number;
}

export const EVENT_EXCHANGE = "parikshahub.events";
export const DEAD_EXCHANGE = "parikshahub.dead";

export const QUEUE_DEFINITIONS = [
  {
    name: "exam.eligibility",
    routingKeys: ["application.eligible", "candidate.photo.updated"],
    prefetch: 100,
  },
  {
    name: "finance.refunds",
    routingKeys: ["objection.upheld"],
    prefetch: 10,
  },
  {
    name: "worker.allocation",
    routingKeys: ["allocation.requested", "centre.cancelled"],
    prefetch: 1,
  },
  {
    name: "exam.admit-card-planning",
    routingKeys: ["allocation.assigned"],
    prefetch: 100,
  },
  {
    name: "worker.admit-card.bulk",
    routingKeys: ["admit_card.requested.bulk"],
    prefetch: 10,
  },
  {
    name: "worker.admit-card.urgent",
    routingKeys: ["admit_card.requested.urgent"],
    prefetch: 2,
  },
  {
    name: "evaluation.attendance",
    routingKeys: ["attendance.recorded", "allocation.assigned"],
    prefetch: 100,
  },
  {
    name: "worker.ingestion",
    routingKeys: ["scan.upload.completed"],
    prefetch: 5,
  },
  {
    name: "evaluation.scoring-planning",
    routingKeys: ["sheet.verified", "answer_key.published"],
    prefetch: 10,
  },
  {
    name: "worker.scoring",
    routingKeys: ["scoring.requested"],
    prefetch: 25,
  },
  {
    name: "evaluation.normalisation",
    routingKeys: ["scoring.completed"],
    prefetch: 1,
  },
  {
    name: "publication.results",
    routingKeys: ["normalisation.completed"],
    prefetch: 5,
  },
  {
    name: "notification.contacts",
    routingKeys: ["candidate.contact.updated"],
    prefetch: 100,
  },
  {
    name: "notification.planning",
    routingKeys: [
      "admit_card.ready",
      "admit_card.revoked",
      "result.published",
      "result.corrected",
      "selection.changed",
    ],
    prefetch: 20,
  },
  {
    name: "worker.notification.sms",
    routingKeys: ["notification.requested.sms"],
    prefetch: 20,
  },
  {
    name: "worker.notification.whatsapp",
    routingKeys: ["notification.requested.whatsapp"],
    prefetch: 20,
  },
  {
    name: "worker.notification.webhook",
    routingKeys: ["notification.requested.webhook"],
    prefetch: 5,
  },
] as const satisfies readonly QueueDefinition[];

export function resolveRoutingKey(eventType: string, payload: Record<string, unknown>): string {
  if (eventType === "admit_card.requested") {
    if (payload.priority === "URGENT") {
      return "admit_card.requested.urgent";
    }
    if (payload.priority === "BULK") {
      return "admit_card.requested.bulk";
    }
    throw new Error("Invalid admit card priority");
  }

  if (eventType === "notification.requested") {
    const channel = payload.channel;

    if (channel !== "SMS" && channel !== "WHATSAPP" && channel !== "WEBHOOK") {
      throw new Error("Invalid notification channel");
    }

    return `notification.requested.${channel.toLowerCase()}`;
  }

  return eventType;
}
