FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
COPY mobile/package.json mobile/package.json
COPY server/package.json server/package.json
COPY database/package.json database/package.json

FROM base AS web
RUN npm ci --no-audit --no-fund
COPY mobile ./mobile
ENV EXPO_PUBLIC_API_URL=/api/v1 CI=1
RUN npm run build:web

FROM base AS api
RUN npm ci --workspace @nutrilens/server --workspace @nutrilens/database --no-audit --no-fund
COPY database ./database
COPY server ./server
RUN npm run db:generate

FROM base AS production
COPY --from=api /app/node_modules ./node_modules
COPY --from=api /app/database ./database
COPY --from=api /app/server ./server
COPY --from=web /app/mobile/dist ./public
ENV NODE_ENV=production WEB_ROOT=/app/public
USER node
EXPOSE 4000
CMD ["sh","-ec","npm run db:migrate && node --import tsx server/src/bootstrap.ts && exec node --import tsx server/src/index.ts"]
