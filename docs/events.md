# ParikshaHub - Event Catalogue

## 1. Event Envelope

All business events use the shared EventEnvelopeSchema
defined in packages/contracts/src/events.ts.

| Field | Type | Required |
|---|---|---|
| eventId | UUID | Yes |
| eventType | Non-empty string | Yes |
| schemaVersion | Positive integer | Yes |
| occurredAt | ISO datetime | Yes |
| correlationId | UUID | Yes |
| causationId | UUID | No |
| source | Non-empty string | Yes |
| payload | JSON object | Yes |

The default schema version is 1.

Event payloads are validated using Zod schemas defined in
packages/contracts/src/business-events.ts.

## 2. Exchanges

| Exchange | Type | Durable |
|---|---|---|
| parikshahub.events | Topic | Yes |
| parikshahub.dead | Direct | Yes |

## 3. Business Event Contracts

The following catalogue describes declared contracts.
Not every contract currently has an active runtime producer
and consumer.

### Application and Finance

| Event | Payload fields |
|---|---|
| application.submitted | applicationId, candidateId, examId |
| payment.confirmed | paymentId, applicationId, amountPaise, gatewayReference |
| application.eligible | applicationId, candidateId, candidateName, examId, districtPreferences, applicationTime, requiresAccessibleSeat, requiresScribe, sourceVersion |
| candidate.photo.updated | candidateId, photoVersion, objectKey, checksum |
| candidate.contact.updated | candidateId, phone, whatsappNumber, sourceVersion |
| refund.completed | refundId, objectionId, paymentId, amountPaise |

### Exam Operations

| Event | Payload fields |
|---|---|
| allocation.requested | runId, examId, seed, inputHash |
| allocation.completed | runId, examId, allocatedCount, inputHash |
| allocation.assigned | allocationId, candidateId, examId, centreId, shiftId, seatId |
| centre.cancelled | centreId, examId, reason |
| admit_card.requested | cardId, candidateId, examId, cardVersion, priority |
| admit_card.ready | cardId, candidateId, examId, cardVersion |
| admit_card.revoked | cardId, candidateId, examId, reason |
| attendance.recorded | allocationId, candidateId, examId, shiftId, status, sourceVersion, recordedAt |

### Evaluation

| Event | Payload fields |
|---|---|
| objection.upheld | objectionId, paymentId, applicationId, amountPaise |
| scan.upload.completed | sessionId, examId, hubId, manifestHash |
| sheet.verified | sheetId, candidateId, examId, shiftId, imageHash |
| sheet.quarantined | sheetId, examId, reason |
| answer_key.published | keyVersionId, examId, keyVersion, status |
| scoring.requested | runId, sheetId, examId, keyVersionId |
| score.calculated | scoreId, runId, sheetId, candidateId, keyVersionId, rawMarks |
| scoring.completed | runId, examId, keyVersionId, completedCount |
| normalisation.completed | normalisationVersionId, scoringRunId, examId, candidateCount |

### Publication

| Event | Payload fields |
|---|---|
| result.published | revisionId, examId, revisionNumber, publishedAt, candidateCount |
| result.corrected | revisionId, previousRevisionId, examId, revisionNumber, reason |
| selection.changed | selectionId, revisionId, candidateId, departmentId, status |

### Notification

| Event | Payload fields |
|---|---|
| notification.requested | notificationId, recipientId, channel, dedupeKey |
| notification.delivered | notificationId, channel, deliveredAt |

## 4. Queue Topology

| Queue | Intended consumer | Routing keys |
|---|---|---|
| exam.eligibility | Exam Operations | application.eligible, candidate.photo.updated |
| finance.refunds | Finance | objection.upheld |
| worker.allocation | Allocation worker | allocation.requested, centre.cancelled |
| exam.admit-card-planning | Exam Operations | allocation.assigned |
| worker.admit-card.bulk | Admit card worker | admit_card.requested.bulk |
| worker.admit-card.urgent | Admit card worker | admit_card.requested.urgent |
| evaluation.attendance | Evaluation | attendance.recorded, allocation.assigned |
| worker.ingestion | Ingestion worker | scan.upload.completed |
| evaluation.scoring-planning | Evaluation | sheet.verified, answer_key.published |
| worker.scoring | Scoring worker | scoring.requested |
| evaluation.normalisation | Evaluation | scoring.completed |
| publication.results | Publication | normalisation.completed |
| notification.contacts | Notification | candidate.contact.updated |
| notification.planning | Notification | admit_card.ready, admit_card.revoked, result.published, result.corrected, selection.changed |
| worker.notification.sms | SMS worker | notification.requested.sms |
| worker.notification.whatsapp | WhatsApp worker | notification.requested.whatsapp |
| worker.notification.webhook | Webhook worker | notification.requested.webhook |

The authoritative queue definitions are located in
packages/messaging/src/topology.ts.

All 17 business queues were successfully provisioned
during container runtime initialisation.

## 5. Delivery Semantics

The messaging architecture supports at-least-once delivery,
publisher confirmations and explicit acknowledgements.

Exactly-once business effects depend on transactional
updates, uniqueness constraints and consumer deduplication.

Processed event identifiers are stored per consumer.

Versioned read models protect against stale event updates.

## 6. Retry and Dead Letter Policy

| Attempt | Delay |
|---|---|
| First retry | 5 seconds |
| Second retry | 15 seconds |
| Third retry | 60 seconds |
| Exhausted retries | Dead-letter queue |

Each business queue has three retry queues and a dead-letter
queue. Retry queues use message TTL and dead-letter routing
back to the original queue.

Shared retry utilities have automated integration tests.

Not every business consumer currently uses these utilities.

## 7. Authentication and Signing

Payment callbacks use HMAC-SHA256 signature verification.

Internal publication readiness requests use a shared
environment-configured authentication secret.

RabbitMQ access requires configured broker credentials.

General business event envelopes do not currently include
cryptographic message signatures.

## 8. Runtime Implementation Status

| Workflow | Status |
|---|---|
| Finance eligibility outbox | Implemented |
| RabbitMQ eligibility publishing | Verified |
| Exam eligibility consumption | Verified |
| Duplicate event protection | Implemented |
| Admit card job execution | Database-backed |
| Notification job execution | Database-backed |
| Allocation completion outbox | Implemented |
| Scan upload completion outbox | Implemented |
| Normalisation completion outbox | Implemented |
| Result publication outbox | Implemented |
| Remaining event orchestration | Partial or planned |

The eligibility polling bridge is the currently verified
cross-service RabbitMQ business workflow.

The presence of a declared queue or event schema does
not imply that its complete business workflow is implemented.

## 9. Authoritative Source Files

- packages/contracts/src/events.ts
- packages/contracts/src/business-events.ts
- packages/messaging/src/topology.ts
- scripts/setup-topology.ts
- scripts/sync-eligibility.ts
- scripts/eligibility-worker.mjs
