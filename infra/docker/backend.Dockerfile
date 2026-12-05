FROM node:24-bookworm-slim

WORKDIR /app

ARG WORKSPACE

COPY . .

RUN npm ci

RUN npm run build -w ${WORKSPACE}

ENV NODE_ENV=production
ENV SERVICE_WORKSPACE=${WORKSPACE}

USER node

CMD ["sh", "-c", "npm run start -w \"$SERVICE_WORKSPACE\""]
