# syntax=docker/dockerfile:1
FROM node:24-slim AS base
WORKDIR /app

# ---- Dépendances de production uniquement
FROM base AS prod-deps
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# ---- Build (toutes les dépendances + compilation AdonisJS/Vite)
FROM base AS build
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN node ace build

# ---- Image finale
FROM base AS production
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3333 \
    LOG_LEVEL=info \
    TZ=UTC
COPY --from=prod-deps /app/node_modules /app/node_modules
COPY --from=build /app/build /app
RUN mkdir -p /app/tmp && chown -R node:node /app
USER node
EXPOSE 3333
CMD ["node", "bin/server.js"]
