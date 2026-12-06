# ParikshaHub - Solution Architecture

## 1. Overview

ParikshaHub is a distributed examination management platform
covering candidate applications, payments, seat allocation,
admit cards, answer-sheet ingestion, scoring, publication
and notifications.

The implementation prioritises correctness, recoverability,
idempotency and measurable performance.

## 2. Architecture

    React Web Portal
           |
       API Gateway
           |
           +-- Application and Finance --> Finance DB
           +-- Exam Operations ---------> Exam DB
           +-- Evaluation --------------> Evaluation DB
           +-- Publication -------------> Publication DB
           +-- Notification ------------> Notification DB

    Finance Outbox --> RabbitMQ --> Eligibility Bridge
                                         |
                                      Exam DB

    Exam DB --> Admit Card Worker --> PDF and QR

    Publication --> Evaluation Readiness API

    Notification DB --> Notification Worker
                              |
                              +-- SMS Simulator
                              +-- WhatsApp Simulator

    Application and Finance --> Payment Simulator

## 3. Service Ownership

| Service | Owned Data |
|---|---|
| Application and Finance | Candidates, applications, payments, callbacks |
| Exam Operations | Centres, shifts, seats, allocations, admit cards |
| Evaluation | Uploads, answer sheets, answer keys, scores |
| Publication | Result revisions, candidate results, merit lists |
| Notification | Contacts, notification jobs, delivery attempts |

Each business service has a separate PostgreSQL database.

The eligibility polling bridge currently connects Finance
and Exam Operations databases. This is an implementation
compromise rather than complete service isolation.

## 4. Requirements and Design Decisions

### Payment Correctness

- Payment requests use idempotency keys.
- Signed callbacks are validated and deduplicated.
- Gateway reconciliation prevents conflicting callbacks
  from reversing confirmed payments.
- Payment confirmation and eligibility event creation
  are committed transactionally.

### Seat Allocation

- Deterministic greedy allocation algorithm.
- Accessible and scribe-supported seating priority.
- District preference and stable candidate ordering.
- Database constraints prevent duplicate active allocations.
- Identical inputs produce identical allocation results.

Accessibility priority takes precedence over ordinary
chronological ordering. The greedy algorithm is not
guaranteed to produce a globally optimal allocation.

### Admit Card Recovery

- Durable database-backed jobs.
- Processing leases and claim tokens.
- Recovery of interrupted jobs.
- QR verification.
- Duplicate generation prevention through job constraints.

### Answer Sheet Ingestion

- Resumable upload sessions.
- Part-level checksum validation.
- Duplicate upload prevention.
- Cross-hub answer-sheet deduplication.
- Conflicting content recorded for review.

### Scoring and Normalisation

- Versioned answer keys.
- Correct answer: +1 mark.
- Incorrect answer: -0.25 marks.
- Unanswered question: 0 marks.
- Dropped question: +1 mark.
- Shift-based statistical normalisation.
- Previous scoring records retained for traceability.

### Publication

- Final answer key required.
- Completed scoring and normalisation required.
- Authenticated Evaluation readiness checks.
- Scheduled publication.
- Numbered result revisions.
- Candidate-visible revision explanations.

## 5. Messaging and Reliability

RabbitMQ provides topic-based event routing,
retry queues and dead-letter infrastructure.

Shared messaging utilities support:

- Publisher confirmations.
- Manual acknowledgements.
- Transactional outboxes.
- Consumer deduplication.
- Processing leases.
- Bounded retries and dead-letter policies.

The eligibility workflow uses RabbitMQ.

Admit card and notification workers currently process
durable database-backed jobs.

Not every declared event route has an active business consumer.

## 6. Security

- JWT-based role authentication.
- Candidate-specific access controls.
- Signed payment callbacks.
- Authenticated internal service endpoints.
- Separate service database credentials.
- Environment-based secret configuration.
- Synthetic demonstration accounts.

Production authentication infrastructure, comprehensive
security auditing and key rotation remain future work.

## 7. Scenario Verification

| Scenario | Result | Evidence |
|---|---|---|
| 1 - Payment recovery | PASS | 13 checks, one payment record |
| 2 - Seat allocation | PASS | 900,000 synthetic allocations |
| 4 - Worker recovery | PASS | 20/20 admit cards completed |
| 7 - Resumable uploads | PASS | 15 checks, one canonical sheet |
| 10 - Revised scoring | PASS | Nine candidates rescored |
| 10 - Publication | PASS | Final-key enforcement and revision visibility |

Results represent individually executed synthetic scenarios.
They are not proof of complete production invariant coverage.

## 8. Performance Evidence

- 900,000 synthetic candidate allocations.
- Allocation algorithm execution: 10.58 seconds.
- Allocation throughput: approximately 85,085 per second.
- Zero observed duplicate seats or capacity violations.
- 18,100 successful authenticated result requests.
- Zero observed result lookup failures.
- Maximum result throughput: 538.83 requests per second.
- Automated tests: 143/143 passed.
- Test files: 16/16 passed.
- Regression duration: 5.42 seconds.

See performance.md for methodology and benchmark limitations.

## 9. Docker Runtime

The platform contains 19 configured containers:

- Four infrastructure containers.
- Five business services.
- One API gateway.
- One React frontend.
- Three external system simulators.
- Three background workers.
- Two initialisation jobs.

Automatic initialisation performs database migrations,
RabbitMQ topology setup, inventory seeding and demo
candidate registration.

Full runtime startup has been verified against existing
database volumes.

## 10. Known Limitations

- Full event-driven orchestration is incomplete.
- Eligibility processing uses a cross-service polling bridge.
- Some workflows require administrative triggers.
- Complete notification guarantees remain unverified.
- Synthetic scan identifiers and answer data are used.
- Complete scenario repeatability requires isolated fixtures.
- Generated files use local Docker volume storage in some workflows.
- Production-scale database persistence is not benchmarked.
- Fresh-volume bootstrap requires additional verification.
- High availability and disaster recovery are not implemented.

## 11. AI Assistance

AI tools assisted with implementation planning, code generation,
debugging, test design and documentation.

Generated changes were exercised through compilation,
ESLint, automated regression tests, scenario runners,
database inspection, Docker startup and performance benchmarks.

Known gaps and unverified behaviour are explicitly documented.

## 12. Related Documents

- [Requirements](requirements.md)
- [Business Invariants](invariants.md)
- [Service Boundaries](service-boundaries.md)
- [Architecture Decisions](decisions/architecture.md)
- [Event Catalogue](events.md)
- [OpenAPI Specification](openapi.yaml)
- [Operations Guide](operations.md)
- [Performance Report](performance.md)
