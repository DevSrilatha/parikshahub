# End-to-End Testing Report

## Environment

- Fresh GitHub clone
- Docker Compose runtime
- Isolated PostgreSQL databases
- RabbitMQ, Redis and MinIO
- Synthetic candidate and examination data

## Candidate Lifecycle

| Operation | Result |
|---|---|
| Candidate registration and application | Demonstrated |
| Payment and eligibility | Demonstrated |
| Administrator authentication | PASS |
| Seat allocation | PASS |
| Admit card generation | PASS |
| Admit card PDF download | PASS |
| Scanning hub authentication | PASS |
| Answer sheet upload and resume | PASS |
| Answer key creation | PASS |
| Initial scoring | PASS |
| Revised answer key scoring | PASS |
| Normalisation | PASS |
| Result publication | PASS |
| Candidate result viewing | PASS |

## Scoring Evidence

- Original raw marks: 115.00
- Revised raw marks: 111.25
- Final normalised marks: 111.25
- Original score preserved
- Three answers revised
- One question dropped

## Defects Identified During Testing

### Scanning Hub API Response Mismatch

The frontend expected missingParts while the evaluation
service returned missing.

Resolution:
Aligned the frontend response property with the backend
API contract.

Retest:
Upload and resume completed successfully.

### Docker Cache Permissions

Vitest could not write temporary configuration files
inside the runtime container.

Resolution:
Added writable cache directories to the runtime Dockerfile.

### MinIO Test Configuration

Storage integration tests used a hardcoded localhost
endpoint that was incompatible with container networking.

Resolution:
Introduced the STORAGE_TEST_HOST environment variable
to support host and container execution.

## Limitations

The demonstrated lifecycle required backend assistance
for synthetic photo references, attendance verification,
answer sheet verification and publication preparation.

Automatic result notification planning is not fully
integrated across the complete candidate lifecycle.

The final post-fix regression and worker recovery retest
outputs must be verified separately.

## Conclusion

The candidate lifecycle was demonstrated from registration
through published result viewing using synthetic data
in a fresh Docker environment.
