FROM node:24-alpine AS app
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-fund --no-audit
COPY src ./src
COPY migrations ./migrations
COPY scripts ./scripts
USER node
CMD ["node", "src/server.ts"]

FROM node:24-alpine AS gates
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY . .
CMD ["./scripts/run-gates.sh"]
