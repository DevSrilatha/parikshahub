# Event Catalogue

## Event Envelope

Every event contains:

- eventId
- eventType
- schemaVersion
- occurredAt
- correlationId
- causationId (optional)
- source
- payload

## Exchanges

- parikshahub.events: durable topic exchange
- parikshahub.dead: durable direct exchange

## Delivery Semantics

At-least-once delivery with publisher confirmations
and manual consumer acknowledgements.

## Retry Policy

- First retry: 5 seconds
- Second retry: 15 seconds
- Third retry: 60 seconds
- Exhausted retries: dead-letter queue

## Business Event Catalogue

Business event names, payload schemas, producers,
consumers and routing keys will be finalized in Phase 2.
