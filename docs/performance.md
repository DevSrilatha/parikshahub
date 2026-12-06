# Performance Benchmark Results

Date: 6 December 2026
Environment: Local Windows machine with Docker infrastructure

## Seat allocation

- Candidates: 900,000
- Allocated candidates: 900,000
- Unallocated candidates: 0
- Duplicate seats: 0
- Capacity violations: 0
- Accessibility violations: 0
- Scribe violations: 0
- District preference violations: 0
- Allocation duration: 10.58 seconds
- Throughput: 85,085 candidates per second
- Observed heap: 664 MB
- Deterministic output verified with reversed input

## Bulk admit card recovery

- Synthetic candidates: 20
- Completed before crash: 10
- Interrupted jobs: 1
- Pending jobs: 9
- Successfully recovered and completed: 20
- Lost jobs: 0
- Duplicate cards: 0
- Total recovery scenario duration: 34.07 seconds

## Result lookup benchmark

| Concurrency | Requests | RPS | P95 ms | P99 ms | Errors |
|---:|---:|---:|---:|---:|---:|
| 5 | 100 | 197.18 | 31.38 | 156.50 | 0 |
| 10 | 1000 | 413.01 | 32.99 | 54.11 | 0 |
| 50 | 2000 | 489.96 | 113.05 | 173.22 | 0 |
| 100 | 5000 | 498.26 | 240.48 | 277.56 | 0 |
| 200 | 10000 | 538.83 | 420.91 | 441.28 | 0 |

Total requests: 18,100
Successful requests: 18,100
Error rate: 0%
Detected score mismatches: 0

## Reproduction

Start PostgreSQL and the Publication service.
Ensure synthetic candidate results are published.

Set LOAD_TEST_CONCURRENCY and LOAD_TEST_REQUESTS,
then execute npm run test:load:results.

The benchmark cycles deterministically through candidate
records ordered by candidate ID.

## Saturation

Throughput shows diminishing returns from approximately
50 concurrent requests. Higher concurrency increases
request latency considerably.

Potential bottlenecks include database connection pooling,
JWT verification, JSON serialisation and request logging.
These are hypotheses and have not been independently profiled.

## Limitations

The result lookup benchmark uses nine published synthetic
candidate records and repeated authenticated HTTP requests.

The benchmark targets the Publication service directly,
rather than the API gateway.

The load generator and application share the local machine.

The allocation benchmark measures the in-memory algorithm,
not database persistence or distributed allocation throughput.

Admit card recovery uses a scaled-down synthetic population.

These figures are measured local results and must not be
interpreted as production-scale capacity guarantees.

Raw result lookup benchmark reports are available in
docs/benchmarks/.

## Benchmark Machine Specifications

- CPU: AMD Ryzen 5 5625U with Radeon Graphics         
- Physical cores: 6
- Logical processors: 12
- RAM: 11.34 GB
- Node.js: v24.18.0
- Docker: Docker version 29.10.1, build c48360f
- Operating system: Windows 11

