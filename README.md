# ParikshaHub

A distributed examination management platform designed for reliable,
large-scale examination workflows.

## Features

- Candidate registration and examination applications
- Idempotent payment processing and callback recovery
- Deterministic examination seat allocation
- Accessible and scribe-supported seating
- Background admit card generation with QR verification
- Resumable answer-sheet uploads and duplicate prevention
- Versioned answer keys, scoring and normalisation
- Scheduled result publication and candidate result lookup
- SMS and WhatsApp notification processing
- Candidate, administrator and scanning hub portals

## Quick Start

Prerequisites:

- Docker Desktop or Docker Engine
- Docker Compose
- Git
- PowerShell for the Windows bootstrap script

Clone the repository:

    git clone https://github.com/DevSrilatha/parikshahub.git
    cd parikshahub

Start the platform on Windows:

    powershell -ExecutionPolicy Bypass -File scripts/bootstrap.ps1

The bootstrap script prepares environment configuration,
generates missing authentication secrets and starts the
containerised platform.

Database migrations, RabbitMQ topology, examination inventory
and demo candidate seeding run automatically.

Check container status:

    docker compose -f docker-compose.yml -f compose.runtime.yml ps -a

## Application URLs

| Component | URL |
|---|---|
| Candidate Portal | http://localhost:5173 |
| Admin Portal | http://localhost:5173/admin |
| Scanning Hub | http://localhost:5173/hub |
| API Gateway | http://localhost:3000 |
| RabbitMQ Management | http://localhost:15672 |
| MinIO Console | http://localhost:9001 |

## Demo Accounts

| Email | Password |
|---|---|
| candidate@example.com | DemoCandidate123! |
| accessible@example.com | DemoCandidate123! |
| payment@example.com | DemoCandidate123! |

Administrator authentication:

    npm run auth:admin

Paste the generated token into the administrator portal.

These accounts and local credentials are for demonstration only.

## Architecture

The platform contains five business services:

- Application and Finance
- Exam Operations
- Evaluation
- Publication
- Notification

Each business service has its own PostgreSQL database.

RabbitMQ provides asynchronous messaging infrastructure.
Transactional outboxes, idempotency keys, database constraints,
processing leases and event deduplication support reliability.

The containerised runtime contains 19 components, including
infrastructure, services, simulators, workers and initialisation jobs.

## Technology Stack

- TypeScript, Node.js and Express
- React and Vite
- PostgreSQL and Drizzle ORM
- RabbitMQ
- Redis
- MinIO
- Docker Compose
- Vitest, Supertest and fast-check

## Automated Testing

For host-based development and testing, install Node.js 24+ and npm.

    npm ci
    npm run build
    npm run lint
    npm test

Latest verified regression results:

- 143 tests passed
- 16 test files passed
- Zero test failures
- Duration: 5.42 seconds

## Scenario Testing

    npm run test:scenarios -- 1
    npm run test:scenarios -- 2
    npm run test:scenarios -- 4
    npm run test:scenarios -- 7
    npm run test:scenarios -- 10

Publication verification:

    npm run scenario:10:publication

The mandatory scenario milestones have passed individually
under documented synthetic test conditions.

Scenario 4 requires stopping the ordinary admit card worker
before running the crash-recovery test.

Some scenario fixtures persist in the database. Repeated
execution of every scenario against an already published
examination is not currently guaranteed.

## Performance

### Seat Allocation

- Synthetic candidates: 900,000
- Successful allocations: 900,000
- Duplicate seats: 0
- Capacity violations: 0
- Deterministic allocation verified
- Algorithm execution: 10.58 seconds
- Throughput: approximately 85,085 allocations per second

This benchmark measures the allocation algorithm, not the
complete production database persistence workflow.

### Result Lookup

- Total requests: 18,100
- Successful requests: 18,100
- Failed requests: 0
- Maximum measured throughput: 538.83 requests/second
- Maximum tested concurrency: 200

The benchmark uses nine synthetic published candidate records
and direct authenticated publication API requests.

See docs/performance.md for benchmark methodology and limitations.

## Repository Structure

    apps/          Frontend and API gateway
    services/      Business services
    workers/       Background processing components
    packages/      Shared engineering utilities
    simulators/    External system simulators
    infra/         Infrastructure configuration
    tests/         Automated tests
    scripts/       Automation and scenario runners
    docs/          Technical documentation

## Documentation

See the docs directory for:

- Requirements and business invariants
- Service boundaries and architecture decisions
- Solution design
- OpenAPI specification
- Event catalogue
- Operations guide
- Performance benchmarks

## Known Limitations

This implementation is a scaled demonstration, not a fully
production-certified examination platform.

- Not every declared RabbitMQ workflow has an active consumer.
- Eligibility synchronisation currently uses a polling bridge.
- Some business operations require explicit administrative triggers.
- Full notification fallback and delivery guarantees require
  additional verification.
- Synthetic answer-sheet data is used in scenario testing.
- Fresh-volume startup and complete scenario repeatability
  require additional verification.
- Local deployment does not include production-grade high
  availability, security infrastructure or disaster recovery.

## Shutdown

    docker compose -f docker-compose.yml -f compose.runtime.yml down

Database volumes are retained unless explicitly removed.
