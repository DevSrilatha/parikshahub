import { describe, expect, it } from "vitest";

import {
  canTransition,
  assertTransition,
  InvalidTransitionError,
  applicationTransitions,
  paymentTransitions,
  refundTransitions,
  objectionTransitions,
  allocationTransitions,
  admitCardTransitions,
  sheetTransitions,
  answerKeyTransitions,
  runTransitions,
  publicationTransitions,
  notificationTransitions,
} from "../../packages/contracts/src/state-machines.js";

describe("Business state machines", () => {
  it("permits application submission", () => {
    expect(canTransition(applicationTransitions, "DRAFT", "SUBMITTED")).toBe(true);
  });

  it("rejects withdrawn application activation", () => {
    expect(canTransition(applicationTransitions, "WITHDRAWN", "ELIGIBLE")).toBe(false);
  });

  it("supports payment timeout reconciliation", () => {
    expect(canTransition(paymentTransitions, "UNCERTAIN", "CONFIRMED")).toBe(true);
  });

  it("rejects confirmed payment downgrade", () => {
    expect(canTransition(paymentTransitions, "CONFIRMED", "FAILED")).toBe(false);
  });

  it("permits verified late payment success", () => {
    expect(canTransition(paymentTransitions, "FAILED", "CONFIRMED")).toBe(true);
  });

  it("rejects duplicate completed refunds", () => {
    expect(canTransition(refundTransitions, "REFUNDED", "PROCESSING")).toBe(false);
  });

  it("rejects silent objection reversal", () => {
    expect(canTransition(objectionTransitions, "UPHELD", "REJECTED")).toBe(false);
  });

  it("rejects revoked allocation activation", () => {
    expect(canTransition(allocationTransitions, "REVOKED", "ACTIVE")).toBe(false);
  });

  it("supports interrupted admit card recovery", () => {
    expect(canTransition(admitCardTransitions, "GENERATING", "QUEUED")).toBe(true);
  });

  it("rejects superseded admit card activation", () => {
    expect(canTransition(admitCardTransitions, "SUPERSEDED", "READY")).toBe(false);
  });

  it("supports manual answer sheet review", () => {
    expect(canTransition(sheetTransitions, "REVIEW_REQUIRED", "VERIFIED")).toBe(true);
  });

  it("rejects superseded answer key activation", () => {
    expect(canTransition(answerKeyTransitions, "SUPERSEDED", "FINAL")).toBe(false);
  });

  it("supports failed processing run recovery", () => {
    expect(canTransition(runTransitions, "FAILED", "RUNNING")).toBe(true);
  });

  it("rejects completed run restart", () => {
    expect(canTransition(runTransitions, "COMPLETED", "RUNNING")).toBe(false);
  });

  it("rejects direct publication of draft results", () => {
    expect(canTransition(publicationTransitions, "DRAFT", "PUBLISHED")).toBe(false);
  });

  it("supports scheduled publication", () => {
    expect(canTransition(publicationTransitions, "SCHEDULED", "PUBLISHED")).toBe(true);
  });

  it("rejects published result modification", () => {
    expect(canTransition(publicationTransitions, "PUBLISHED", "DRAFT")).toBe(false);
  });

  it("accepts late delivery confirmation", () => {
    expect(canTransition(notificationTransitions, "UNCERTAIN", "DELIVERED")).toBe(true);
  });

  it("rejects delivered notification retry", () => {
    expect(canTransition(notificationTransitions, "DELIVERED", "PENDING")).toBe(false);
  });

  it("throws on invalid transitions", () => {
    expect(() => assertTransition(paymentTransitions, "CONFIRMED", "PENDING")).toThrow(
      InvalidTransitionError,
    );
  });
});
