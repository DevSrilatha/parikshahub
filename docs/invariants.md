# Business Invariants

These conditions must survive concurrency, retries,
restarts and out-of-order events.

| ID  | Invariant                                                | Planned enforcement                                          |
| --- | -------------------------------------------------------- | ------------------------------------------------------------ |
| I01 | No duplicate exam charges or eligible objection refunds  | Unique constraints, gateway idempotency and reconciliation   |
| I02 | No centre-shift capacity violation                       | Explicit seats and unique active allocations                 |
| I03 | Exactly one allocated seat and deterministic allocation  | Unique active candidate allocation and stable input ordering |
| I04 | No lost answer sheets or duplicate authoritative scoring | Checksums, durable jobs and versioned score uniqueness       |
| I05 | Every mark is traceable                                  | Immutable sheet, key and normalisation references            |
| I06 | No incomplete or premature publication                   | Completion barrier and injectable clock                      |
| I07 | No silent published result changes                       | Immutable numbered revisions                                 |
| I08 | Replaced cards and selections become invalid             | Authoritative revocation checks                              |
| I09 | Reliable notifications without same-channel duplicates   | Idempotency, delivery reconciliation and fallback            |
| I10 | Candidate data remains private                           | RBAC, ownership validation and private storage               |

## Verification Policy

Every invariant requires automated business tests.

Infrastructure and utility tests alone do not establish
business correctness.

External exactly-once effects depend on stable idempotency
keys and external system reconciliation.

## Current Status

All ten invariants are defined.

Business enforcement and scenario verification remain pending.
