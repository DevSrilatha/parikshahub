# ParikshaHub - Operations Guide

## 1. Local Startup

Prerequisites: Docker Desktop, Docker Compose and Git.

Windows startup:

    powershell -ExecutionPolicy Bypass -File scripts/bootstrap.ps1

The bootstrap prepares local environment configuration,
generates missing secrets and starts the container runtime.

## 2. Container Status

    docker compose -f docker-compose.yml -f compose.runtime.yml ps -a

Expected:

- Four healthy infrastructure containers.
- Thirteen running application and worker containers.
- Two initialisation containers exited with code 0.

## 3. Initialisation

    docker compose -f docker-compose.yml -f compose.runtime.yml logs runtime-init demo-seed

Initialisation includes:

- Five service database migrations.
- Seventeen RabbitMQ business queues.
- Three examination centres.
- Three examination shifts.
- 1800 seats.
- 180 accessible seats.
- 90 scribe-supported seats.
- Three demo candidate accounts.

## 4. Application Ports

| Component | Port |
|---|---|
| API Gateway | 3000 |
| Application and Finance | 3001 |
| Exam Operations | 3002 |
| Evaluation | 3003 |
| Publication | 3004 |
| Notification | 3005 |
| Payment Simulator | 4001 |
| SMS Simulator | 4002 |
| WhatsApp Simulator | 4003 |
| Web Portal | 5173 |
| RabbitMQ Management | 15672 |
| MinIO Console | 9001 |

Backend services and simulators expose /health endpoints.

All nine API and simulator health checks passed during
container runtime verification.

## 5. Worker Monitoring

    docker compose -f docker-compose.yml -f compose.runtime.yml logs --tail 50 eligibility-worker admit-card-worker notification-worker

Inspect RabbitMQ queues:

    docker compose exec -T rabbitmq rabbitmqctl list_queues name messages_ready messages_unacknowledged consumers

The eligibility bridge uses polling, so a registered
consumer count of zero is possible during normal operation.

## 6. Failure Recovery

Restart an individual service:

    docker compose -f docker-compose.yml -f compose.runtime.yml restart web

Database-backed worker jobs use leases and claim tokens.

Inspect expired leases, failed jobs and dead-letter messages
before attempting manual recovery.

Never delete persistent volumes during routine recovery.

## 7. Measured Performance

### Allocation

- Candidates: 900000
- Successful allocations: 900000
- Algorithm duration: 10.58 seconds
- Throughput: approximately 85085 allocations/sec
- Observed duplicate seats: 0
- Observed capacity violations: 0

This measures algorithm execution rather than full
database persistence and orchestration.

### Admit Card Recovery

- Jobs: 20
- Completed: 20
- Lost jobs: 0
- Duplicate completed jobs: 0
- Recovery scenario duration: 34.07 seconds

This is a recovery test, not a full-scale throughput test.

### Result Lookup

| Concurrency | Requests | Requests/sec | p95 ms |
|---|---|---|---|
| 5 | 100 | 197.18 | 31.38 |
| 10 | 1000 | 413.01 | 32.99 |
| 50 | 2000 | 489.96 | 113.05 |
| 100 | 5000 | 498.26 | 240.48 |
| 200 | 10000 | 538.83 | 420.91 |

Total requests: 18100.
Observed failures: 0.

Throughput gains diminish beyond concurrency 50.
The underlying bottleneck has not been independently profiled.

See performance.md for benchmark methodology.

## 8. Proposed Monitoring and Alerts

| Metric | Proposed Alert |
|---|---|
| Duplicate payment | Any occurrence |
| Seat capacity violation | Any occurrence |
| Dead-letter messages | Greater than zero |
| Expired processing leases | Sustained increase |
| Result API error rate | Above 1 percent |
| Result API p95 latency | Above 500 ms |
| Database connection usage | Above 80 percent |
| Queue backlog | Sustained growth |
| Incomplete publication | Any occurrence |

These are proposed thresholds, not deployed monitoring alerts.

## 9. Scaling Strategy

- Horizontally scale stateless API services.
- Scale worker pools independently.
- Apply bounded concurrency and backpressure.
- Introduce database connection pooling.
- Use durable object storage for generated files.
- Cache immutable published result snapshots.
- Measure queue drain rates and database saturation.
- Separate algorithm benchmarks from persistence benchmarks.

## 10. Illustrative Monthly Cloud Cost

| Component | Estimated USD/month |
|---|---|
| Application compute | 100-250 |
| Database | 75-200 |
| Message broker | 50-150 |
| Storage and monitoring | 25-100 |
| Total | 250-700 |

These are illustrative assumptions for a small cloud
demonstration, not actual provider quotations or
validated examination-day infrastructure estimates.

Local demonstration requires no paid cloud services.

## 11. Troubleshooting

Vite EACCES errors indicate dependency-cache permissions.

The runtime Dockerfile includes a cache ownership fix
for the non-root node runtime user.

For database errors, inspect container health and environment
configuration without exposing secret values.

## 12. Testing

Host-based testing requires Node.js 24 and npm.

    npm ci
    npm run build
    npm run lint
    npm test

Latest verified regression:

- 143 tests passed.
- 16 test files passed.
- Zero failures.
- Duration: 5.42 seconds.

## 13. Shutdown

    docker compose -f docker-compose.yml -f compose.runtime.yml down

Persistent database volumes are retained.

## 14. Known Operational Limitations

- Fresh-volume bootstrap is not yet fully verified.
- Full notification delivery guarantees remain unverified.
- Not every RabbitMQ route has an active consumer.
- Some scenario fixtures persist between test executions.
- Production TLS, backups, monitoring, high availability
  and disaster recovery remain outstanding.
