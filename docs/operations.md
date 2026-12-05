# Operations Guide

## Prerequisites

- Node.js 24
- npm
- Docker Desktop
- Git

## Local Setup

1. Copy .env.example to .env.
2. Configure local credentials and JWT secret.
3. Run npm ci.
4. Start infrastructure.

   docker compose up -d --wait

## Infrastructure Status

    docker compose ps

## Build and Testing

    npm run build
    npm run lint
    npm run test:unit
    npm run test:integration
    npm audit

## Application Containers

    docker compose -f docker-compose.yml -f compose.apps.yml up -d --build

## Troubleshooting

Inspect container status and logs.

    docker compose ps -a
    docker compose logs

## Data Protection

Never commit environment secrets.
Do not delete persistent volumes during normal restarts.

## Production Readiness

Production credentials, TLS, backups, access controls,
monitoring and recovery procedures remain pending.
