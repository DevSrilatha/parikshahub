# ParikshaHub - Business Requirements

## Functional Requirements

| ID   | Requirement                                       |
| ---- | ------------------------------------------------- |
| FR01 | Candidate registration and authentication         |
| FR02 | Applications with three district preferences      |
| FR03 | INR 500 examination fee and eligible waivers      |
| FR04 | Payment reconciliation and callback deduplication |
| FR05 | Deterministic centre and seat allocation          |
| FR06 | Accessibility and scribe requirements             |
| FR07 | Versioned admit cards and QR verification         |
| FR08 | Centre cancellation and reallocation              |
| FR09 | Resumable answer sheet uploads                    |
| FR10 | Duplicate sheet detection and manual review       |
| FR11 | Provisional and revised answer keys               |
| FR12 | Paid objections and exactly-once eligible refunds |
| FR13 | Scoring and versioned rescoring                   |
| FR14 | Shift-wise normalisation                          |
| FR15 | Scheduled result publication                      |
| FR16 | Merit ranking and selection                       |
| FR17 | Numbered result corrections                       |
| FR18 | Candidate and department notifications            |
| FR19 | Offline attendance and late event reconciliation  |
| FR20 | Candidate photo updates and urgent card reissue   |

## Non-functional Requirements

- 900000 applicants.
- 450 examination centres across 30 districts.
- Three examination shifts.
- 150 questions per shift.
- 200000 answer sheet uploads per night.
- 900000 admit card downloads over 48 hours.
- 2000000 result lookups in the first hour.
- 900000 notifications within 30 minutes.
- Independent worker scaling.
- Durable background processing and crash recovery.
- Back-pressure and bounded retries.
- Rebuildable read models.
- End-to-end correlation IDs.
- Configurable application clock.
- Private candidate data and object storage.

These are target requirements, not measured system capacity.

## Scoring

- Correct answer: +1.
- Incorrect answer: -0.25.
- Unanswered question: 0.
- Dropped question: +1 for every candidate.
- Multiple accepted answers: any accepted answer is correct.

Normalised marks:

(raw - shift_mean) / shift_standard_deviation

- overall_standard_deviation + overall_mean

Round normalised marks to two decimal places.

Ranking order:

1. Higher normalised marks.
2. Fewer incorrect answers.
3. Earlier date of birth.
4. Candidate ID as an additional deterministic tie-breaker.

## Implementation Priority

P0: Scenarios 1, 2, 4, 7 and 10.

P1: Scenarios 3, 5, 9, 11, 12, 13 and 16.

P2: Scenarios 6, 8, 14, 15, 17 and 18.

Prioritise complete and tested workflows over incomplete features.
