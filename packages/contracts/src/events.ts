import { z } from "zod";
import { randomUUID } from "node:crypto";

export const EventEnvelopeSchema = z.object({
  eventId: z.uuid(),
  eventType: z.string().min(1),
  schemaVersion: z.number().int().positive(),
  occurredAt: z.iso.datetime(),
  correlationId: z.uuid(),
  causationId: z.uuid().optional(),
  source: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
});

export type EventEnvelope = z.infer<typeof EventEnvelopeSchema>;

export interface CreateEventOptions {
  eventType: string;
  source: string;
  payload: Record<string, unknown>;
  correlationId?: string;
  causationId?: string;
  occurredAt?: string;
  schemaVersion?: number;
}

export function createEvent(options: CreateEventOptions): EventEnvelope {
  return EventEnvelopeSchema.parse({
    eventId: randomUUID(),
    eventType: options.eventType,
    schemaVersion: options.schemaVersion ?? 1,
    occurredAt: options.occurredAt ?? new Date().toISOString(),
    correlationId: options.correlationId ?? randomUUID(),
    causationId: options.causationId,
    source: options.source,
    payload: options.payload,
  });
}

export function validateEvent(input: unknown): EventEnvelope {
  return EventEnvelopeSchema.parse(input);
}
