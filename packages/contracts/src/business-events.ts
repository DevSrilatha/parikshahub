import { z } from "zod";

const id = z.string().uuid();
const version = z.number().int().positive();
const dateTime = z.string().datetime();
const count = z.number().int().nonnegative();

export const businessEventSchemas = {
  "application.submitted": z.object({
    applicationId: id,
    candidateId: id,
    examId: id,
  }),

  "payment.confirmed": z.object({
    paymentId: id,
    applicationId: id,
    amountPaise: z.number().int().positive(),
    gatewayReference: z.string().min(1),
  }),

  "application.eligible": z.object({
    applicationId: id,
    candidateId: id,
    candidateName: z.string().min(1),
    examId: id,
    districtPreferences: z.array(z.string()).length(3),
    applicationTime: dateTime,
    requiresAccessibleSeat: z.boolean(),
    requiresScribe: z.boolean(),
    sourceVersion: version,
  }),

  "candidate.photo.updated": z.object({
    candidateId: id,
    photoVersion: version,
    objectKey: z.string().min(1),
    checksum: z.string().min(1),
  }),

  "candidate.contact.updated": z.object({
    candidateId: id,
    phone: z.string().nullable(),
    whatsappNumber: z.string().nullable(),
    sourceVersion: version,
  }),

  "objection.upheld": z.object({
    objectionId: id,
    paymentId: id,
    applicationId: id,
    amountPaise: z.literal(10000),
  }),

  "refund.completed": z.object({
    refundId: id,
    objectionId: id,
    paymentId: id,
    amountPaise: z.literal(10000),
  }),

  "allocation.requested": z.object({
    runId: id,
    examId: id,
    seed: z.number().int(),
    inputHash: z.string().min(1),
  }),

  "allocation.completed": z.object({
    runId: id,
    examId: id,
    allocatedCount: count,
    inputHash: z.string().min(1),
  }),

  "allocation.assigned": z.object({
    allocationId: id,
    candidateId: id,
    examId: id,
    centreId: id,
    shiftId: id,
    seatId: id,
  }),

  "centre.cancelled": z.object({
    centreId: id,
    examId: id,
    reason: z.string().min(1),
  }),

  "admit_card.requested": z.object({
    cardId: id,
    candidateId: id,
    examId: id,
    cardVersion: version,
    priority: z.enum(["BULK", "URGENT"]),
  }),

  "admit_card.ready": z.object({
    cardId: id,
    candidateId: id,
    examId: id,
    cardVersion: version,
  }),

  "admit_card.revoked": z.object({
    cardId: id,
    candidateId: id,
    examId: id,
    reason: z.string().min(1),
  }),

  "attendance.recorded": z.object({
    allocationId: id,
    candidateId: id,
    examId: id,
    shiftId: id,
    status: z.enum(["PRESENT", "ABSENT"]),
    sourceVersion: version,
    recordedAt: dateTime,
  }),

  "scan.upload.completed": z.object({
    sessionId: id,
    examId: id,
    hubId: z.string().min(1),
    manifestHash: z.string().min(1),
  }),

  "sheet.verified": z.object({
    sheetId: id,
    candidateId: id,
    examId: id,
    shiftId: id,
    imageHash: z.string().min(1),
  }),

  "sheet.quarantined": z.object({
    sheetId: id,
    examId: id,
    reason: z.string().min(1),
  }),

  "answer_key.published": z.object({
    keyVersionId: id,
    examId: id,
    keyVersion: version,
    status: z.enum(["PROVISIONAL", "FINAL"]),
  }),

  "scoring.requested": z.object({
    runId: id,
    sheetId: id,
    examId: id,
    keyVersionId: id,
  }),

  "score.calculated": z.object({
    scoreId: id,
    runId: id,
    sheetId: id,
    candidateId: id,
    keyVersionId: id,
    rawMarks: z.number(),
  }),

  "scoring.completed": z.object({
    runId: id,
    examId: id,
    keyVersionId: id,
    completedCount: count,
  }),

  "normalisation.completed": z.object({
    normalisationVersionId: id,
    scoringRunId: id,
    examId: id,
    candidateCount: count,
  }),

  "result.published": z.object({
    revisionId: id,
    examId: id,
    revisionNumber: version,
    publishedAt: dateTime,
    candidateCount: count,
  }),

  "result.corrected": z.object({
    revisionId: id,
    previousRevisionId: id,
    examId: id,
    revisionNumber: version,
    reason: z.string().min(1),
  }),

  "selection.changed": z.object({
    selectionId: id,
    revisionId: id,
    candidateId: id,
    departmentId: z.string().min(1),
    status: z.enum(["SELECTED", "SUPERSEDED", "WITHDRAWN"]),
  }),

  "notification.requested": z.object({
    notificationId: id,
    recipientId: z.string().min(1),
    channel: z.enum(["SMS", "WHATSAPP", "WEBHOOK"]),
    dedupeKey: z.string().min(1),
  }),

  "notification.delivered": z.object({
    notificationId: id,
    channel: z.enum(["SMS", "WHATSAPP", "WEBHOOK"]),
    deliveredAt: dateTime,
  }),
} as const;

export type BusinessEventType = keyof typeof businessEventSchemas;

export type BusinessEventPayload<T extends BusinessEventType> = z.infer<
  (typeof businessEventSchemas)[T]
>;

export function validateBusinessPayload<T extends BusinessEventType>(
  eventType: T,
  payload: unknown,
) {
  return businessEventSchemas[eventType].parse(payload);
}

export function isBusinessEventType(value: string): value is BusinessEventType {
  return Object.prototype.hasOwnProperty.call(businessEventSchemas, value);
}
