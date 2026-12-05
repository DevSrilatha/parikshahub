import { randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";

interface RequestContext {
  correlationId: string;
}

const context = new AsyncLocalStorage<RequestContext>();

export function createCorrelationId(): string {
  return randomUUID();
}

export function runWithCorrelationId<T>(correlationId: string, callback: () => T): T {
  return context.run({ correlationId }, callback);
}

export function getCorrelationId(): string | undefined {
  return context.getStore()?.correlationId;
}
