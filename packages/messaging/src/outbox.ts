import type { EventEnvelope } from "@parikshahub/packages-contracts";

export type OutboxStatus = "pending" | "processing" | "published" | "failed";

export interface OutboxRecord {
  id: string;
  event: EventEnvelope;
  status: OutboxStatus;
  attempts: number;
  createdAt: Date;
  nextAttemptAt: Date;
  publishedAt?: Date;
  lockedUntil?: Date;
  claimToken?: string;
  lastError?: string;
}

export interface OutboxRepository<TTransaction> {
  enqueue(transaction: TTransaction, event: EventEnvelope): Promise<void>;

  claimPending(limit: number, now: Date, leaseMilliseconds: number): Promise<OutboxRecord[]>;

  markPublished(id: string, claimToken: string, publishedAt: Date): Promise<void>;

  markFailed(id: string, claimToken: string, error: string, nextAttemptAt: Date): Promise<void>;
}
