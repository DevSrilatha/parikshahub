FROM node:24-bookworm-slim

WORKDIR /app

COPY --chown=node:node . .

RUN npm ci

RUN npm run build -w packages/contracts

RUN npm run build --workspace=packages/config \
    --workspace=packages/clock \
    --workspace=packages/logger \
    --workspace=packages/messaging \
    --workspace=packages/storage \
    --if-present

RUN npm run build

RUN mkdir -p /app/generated/admit-cards \
    /app/generated/scans \
    /app/generated/reports \
    && chown -R node:node /app/generated \
    && chown node:node /app

ENV NODE_ENV=production

RUN mkdir -p /app/apps/web/node_modules/.vite && chown -R node:node /app/apps/web/node_modules/.vite

USER node

CMD ["node", "--version"]

