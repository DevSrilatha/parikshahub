import type { EventEnvelope } from "@parikshahub/packages-contracts";

export interface DeduplicationRepository<TTransaction> {
  tryRegister(
    transaction: TTransaction,
    consumerName: string,
    eventId: string,
    processedAt: Date,
  ): Promise<boolean>;
}

export interface TransactionManager<TTransaction> {
  run<T>(operation: (transaction: TTransaction) => Promise<T>): Promise<T>;
}

export type ProcessingResult = "processed" | "duplicate";

export async function processIdempotently<TTransaction>(
  transactionManager: TransactionManager<TTransaction>,
  repository: DeduplicationRepository<TTransaction>,
  consumerName: string,
  event: EventEnvelope,
  handler: (transaction: TTransaction, event: EventEnvelope) => Promise<void>,
  now: () => Date = () => new Date(),
): Promise<ProcessingResult> {
  return transactionManager.run(async (transaction) => {
    const registered = await repository.tryRegister(
      transaction,
      consumerName,
      event.eventId,
      now(),
    );

    if (!registered) {
      return "duplicate";
    }

    await handler(transaction, event);

    return "processed";
  });
}
