# Architecture Decision Records

## ADR-001 - Service-owned databases

Decision:

Retain five logical databases within one PostgreSQL instance.

- application_finance_db
- exam_operations_db
- evaluation_db
- publication_db
- notification_db

Reason:

Preserve service ownership while reducing operational overhead.

No service may directly access another service's database.

Trade-off:

All databases share one physical failure domain.

## ADR-002 - RabbitMQ

Decision:

Reuse the existing RabbitMQ messaging infrastructure.

Use durable queues, persistent messages, publisher confirms,
manual acknowledgements and bounded retries.

Default retry intervals: 5, 15 and 60 seconds.

Trade-off:

At-least-once delivery requires idempotent consumers.

## ADR-003 - Transactional consistency

Decision:

Persist business state and outgoing events in the same
PostgreSQL transaction.

Consumers register event IDs in the same transaction
as their business changes.

Database-backed implementations remain pending.

## ADR-004 - Payment uncertainty

Decision:

Reuse stable payment references and idempotency keys.

Do not initiate another charge while payment status
remains uncertain.

Reconcile conflicting callbacks and status queries.

## ADR-005 - Allocation correctness

Decision:

Accessibility is a mandatory constraint.

Use district preference and application time for priority.

Use candidate ID as a final deterministic tie-breaker.

If a complete feasible allocation cannot be produced,
report the shortage instead of overbooking.

## ADR-006 - Publication correctness

Decision:

Correctness takes precedence over the announced release
time if scoring is incomplete.

Never expose results before the scheduled publication time.

Corrections create immutable numbered revisions.

## ADR-007 - Normalisation edge cases

Decision:

Use population standard deviation.

When shift standard deviation is zero, use the overall mean
for that shift and record the fallback in the versioned policy.

## ADR-008 - Urgent background work

Decision:

Use separate urgent and bulk queues for admit card jobs.

Prevent bulk work from starving urgent requests.

## ADR-009 - Notification throughput

Decision:

Use controlled SMS throughput and WhatsApp fallback or
parallel delivery where required.

SMS alone cannot meet the 30-minute notification target.

## ADR-010 - Object storage

Decision:

Retain MinIO as the local object storage server.

Use AWS S3 SDK v3 instead of the vulnerable MinIO SDK.

Keep object storage private and authorise downloads.

## ADR-011 - Unreadable or conflicting sheets

Decision:

Quarantine conflicting or corrupt sheets.

Continue scoring valid sheets independently.

Block final publication until required sheets are accounted for.

## ADR-012 - Implementation scope

Decision:

Prioritise the five minimum assessment scenarios.

Reuse existing Phase 1 services, packages and databases.

Avoid additional infrastructure unless required.
