# Service Boundaries and Dependencies

## Architecture

ParikshaHub uses independently owned services communicating
through REST APIs and RabbitMQ events.

The API gateway is the public application entry point.

## Service Ownership

| Service             | Database               | Responsibilities                                             |
| ------------------- | ---------------------- | ------------------------------------------------------------ |
| Application Finance | application_finance_db | Candidates, applications, payments, objections, refunds      |
| Exam Operations     | exam_operations_db     | Centres, shifts, seats, allocations, attendance, admit cards |
| Evaluation          | evaluation_db          | Uploads, sheets, answer keys, scores, normalisation          |
| Publication         | publication_db         | Results, merit lists, revisions, selections                  |
| Notification        | notification_db        | Notifications, delivery attempts, receipts                   |
| Gateway             | None                   | Routing, authentication, request validation                  |

## Database Owners

- application_finance_user
- exam_operations_user
- evaluation_user
- publication_user
- notification_user

Each service uses only its own database credentials.

Cross-service identifiers are logical references, not
cross-database foreign keys.

## Worker Ownership

| Worker       | Owning service  |
| ------------ | --------------- |
| allocation   | exam-operations |
| admit-card   | exam-operations |
| ingestion    | evaluation      |
| scoring      | evaluation      |
| notification | notification    |

Workers operate within the data boundary of their
owning service and scale independently.

Normalisation initially belongs to the evaluation workflow.

## Proposed Business Event Flow

1. Application Finance confirms application eligibility.
2. Exam Operations consumes eligible application events.
3. Allocation worker assigns examination seats.
4. Admit card worker generates versioned PDF documents.
5. Evaluation consumes allocation and attendance information.
6. Ingestion worker validates uploaded answer sheets.
7. Scoring worker calculates versioned marks.
8. Evaluation computes normalised marks.
9. Publication builds and activates a result revision.
10. Notification delivers candidate and department messages.

## Dependency Rules

- No cross-service database access.
- No direct cross-database joins.
- No shared mutable business tables.
- Consumers maintain their own required projections.
- Business events are versioned.
- Business changes and outgoing events commit atomically.
- Consumer deduplication occurs in the business transaction.
- Redis is not the authoritative source of financial or exam data.
- Object storage contains private files.
- Public QR verification exposes only minimal verification data.

## Shared Packages

- contracts: event schemas and shared interfaces.
- messaging: RabbitMQ and reliability utilities.
- clock: injectable time.
- logger: structured logs and correlation IDs.
- storage: S3-compatible object storage.
- config: environment validation.

Shared packages must not contain cross-service business state.

## Deployment

All five logical databases currently share one PostgreSQL
instance. This simplifies operations but creates a shared
physical database failure domain.

No additional infrastructure is required at this stage.

## Implementation Status

Service skeletons and infrastructure exist.

Business handlers, database tables, event subscriptions,
worker processes and API routing remain pending.
