export type TransitionMap<T extends string> = Readonly<Record<T, readonly T[]>>;

export class InvalidTransitionError extends Error {
  constructor(from: string, to: string) {
    super(`Invalid state transition: ${from} -> ${to}`);
    this.name = "InvalidTransitionError";
  }
}

export function canTransition<T extends string>(
  transitions: TransitionMap<T>,
  from: T,
  to: T,
): boolean {
  return transitions[from].includes(to);
}

export function assertTransition<T extends string>(
  transitions: TransitionMap<T>,
  from: T,
  to: T,
): void {
  if (!canTransition(transitions, from, to)) {
    throw new InvalidTransitionError(from, to);
  }
}

export const applicationTransitions = {
  DRAFT: ["SUBMITTED", "WITHDRAWN"],
  SUBMITTED: ["FEE_PENDING", "WAIVED", "WITHDRAWN"],
  FEE_PENDING: ["FEE_CONFIRMED", "WITHDRAWN"],
  FEE_CONFIRMED: ["ELIGIBLE", "WITHDRAWN"],
  WAIVED: ["ELIGIBLE", "WITHDRAWN"],
  ELIGIBLE: ["WITHDRAWN"],
  WITHDRAWN: [],
} as const;

export const paymentTransitions = {
  INITIATED: ["PENDING", "UNCERTAIN", "CONFIRMED", "FAILED"],
  PENDING: ["UNCERTAIN", "CONFIRMED", "FAILED"],
  UNCERTAIN: ["CONFIRMED", "FAILED"],
  CONFIRMED: [],
  FAILED: ["CONFIRMED"],
} as const;

export const refundTransitions = {
  PENDING: ["PROCESSING"],
  PROCESSING: ["REFUNDED", "UNCERTAIN", "FAILED"],
  UNCERTAIN: ["REFUNDED", "FAILED"],
  FAILED: ["PROCESSING", "REFUNDED"],
  REFUNDED: [],
} as const;

export const objectionTransitions = {
  DRAFT: ["PAYMENT_PENDING"],
  PAYMENT_PENDING: ["SUBMITTED"],
  SUBMITTED: ["UNDER_REVIEW"],
  UNDER_REVIEW: ["UPHELD", "REJECTED"],
  UPHELD: [],
  REJECTED: [],
} as const;

export const allocationTransitions = {
  ACTIVE: ["REVOKED", "SUPERSEDED"],
  REVOKED: [],
  SUPERSEDED: [],
} as const;

export const admitCardTransitions = {
  QUEUED: ["GENERATING", "SUPERSEDED", "REVOKED"],
  GENERATING: ["READY", "FAILED", "QUEUED", "SUPERSEDED", "REVOKED"],
  READY: ["SUPERSEDED", "REVOKED"],
  FAILED: ["QUEUED", "SUPERSEDED", "REVOKED"],
  SUPERSEDED: [],
  REVOKED: [],
} as const;

export const sheetTransitions = {
  UPLOADED: ["VALIDATING", "QUARANTINED"],
  VALIDATING: ["VERIFIED", "REVIEW_REQUIRED", "QUARANTINED"],
  REVIEW_REQUIRED: ["VERIFIED", "QUARANTINED"],
  QUARANTINED: ["REVIEW_REQUIRED"],
  VERIFIED: ["SCORED", "REVIEW_REQUIRED"],
  SCORED: [],
} as const;

export const answerKeyTransitions = {
  DRAFT: ["PROVISIONAL", "FINAL"],
  PROVISIONAL: ["SUPERSEDED", "FINAL"],
  FINAL: ["SUPERSEDED"],
  SUPERSEDED: [],
} as const;

export const runTransitions = {
  PENDING: ["RUNNING"],
  RUNNING: ["COMPLETED", "FAILED"],
  FAILED: ["RUNNING"],
  COMPLETED: [],
} as const;

export const publicationTransitions = {
  DRAFT: ["VALIDATING", "FAILED"],
  VALIDATING: ["READY", "FAILED"],
  READY: ["SCHEDULED", "FAILED"],
  SCHEDULED: ["PUBLISHED", "FAILED"],
  PUBLISHED: ["SUPERSEDED", "WITHDRAWN"],
  SUPERSEDED: [],
  WITHDRAWN: [],
  FAILED: ["VALIDATING"],
} as const;

export const notificationTransitions = {
  PENDING: ["PROCESSING"],
  PROCESSING: ["ACCEPTED", "DELIVERED", "UNCERTAIN", "FAILED"],
  ACCEPTED: ["DELIVERED", "UNCERTAIN", "FAILED"],
  UNCERTAIN: ["DELIVERED", "FAILED", "DEAD_LETTERED"],
  FAILED: ["PENDING", "DELIVERED", "DEAD_LETTERED"],
  DEAD_LETTERED: ["PENDING", "DELIVERED"],
  DELIVERED: [],
} as const;
