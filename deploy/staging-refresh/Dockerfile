# syntax=docker/dockerfile:1
# Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
# Espelha produção no staging (apps/api/src/infra/database/stagingRefresh/). Cliente do Postgres 18 = mesmo do
# deploy/backup/: pg_restore mais antigo recusa o dump. Bun (musl) para rodar as migrations do próprio app na cópia.
FROM oven/bun:1.3.14-alpine AS build
WORKDIR /app
COPY package.json bun.lock tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/frontend-panel/package.json apps/frontend-panel/
COPY apps/frontend-site/package.json apps/frontend-site/
RUN bun install --frozen-lockfile
COPY apps/api ./apps/api

FROM postgres:18-alpine@sha256:9a8afca54e7861fd90fab5fdf4c42477a6b1cb7d293595148e674e0a3181de15
RUN apk add --no-cache ca-certificates libgcc libstdc++ openssl
COPY --from=build /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY --from=build /app/package.json /app/bun.lock /app/tsconfig.base.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api ./apps/api
USER postgres
ENTRYPOINT ["bun", "apps/api/src/infra/database/stagingRefresh/runStagingRefresh.ts"]
