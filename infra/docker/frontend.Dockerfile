FROM node:24-bookworm-slim

WORKDIR /app

COPY . .

RUN npm ci

EXPOSE 5173

USER node

CMD ["npm", "run", "dev", "-w", "apps/web"]
