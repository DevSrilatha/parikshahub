# ParikshaHub - Solution Architecture

## Overview

ParikshaHub is a distributed examination management platform.

## Technology Stack

- TypeScript and Node.js
- Express
- React and Vite
- PostgreSQL
- RabbitMQ
- Redis
- MinIO with AWS S3 SDK
- Docker Compose
- Vitest, Supertest, Fast-check and k6

## Architectural Principles

- Independent service responsibilities
- Database ownership per service
- Event-driven communication
- At-least-once message delivery
- Transactional outbox pattern
- Idempotent event processing
- Bounded retries and dead-letter queues
- Injectable clock
- Structured logging and correlation IDs

## Service Boundaries

- API Gateway
- Application and Finance
- Exam Operations
- Evaluation
- Publication
- Notification

## Database Design

To be completed in Phase 2.

## Business Invariants

To be defined from assessment requirements in Phase 2.

## Failure Handling

Publisher confirmations, manual acknowledgements,
bounded retries and dead-letter queues are implemented.

Database-backed outbox and consumer deduplication
remain pending.

## Deployment

Local development uses Docker Compose.
Production deployment design remains pending.

## Detailed Architecture Documents

- [Business Requirements](requirements.md)
- [Business Invariants](invariants.md)
- [Architecture Decisions](decisions/architecture.md)
- [Service Boundaries](service-boundaries.md)
- [Event Catalogue](events.md)
- [Operations Guide](operations.md)
