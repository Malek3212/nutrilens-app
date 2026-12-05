FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
COPY mobile/package.json mobile/package.json
COPY server/package.json server/package.json
COPY database/package.json database/package.json
RUN npm ci --workspace @nutrilens/server --workspace @nutrilens/database --include-workspace-root --no-audit --no-fund
COPY database ./database
COPY server ./server
RUN npm run db:generate
USER node
EXPOSE 4000
CMD ["npm","start"]
