# Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
# One image: builds the panel and the site, then runs the API, which serves /v1, /painel, /reservas and /aviso.js.
FROM oven/bun:1.3.14 AS build
WORKDIR /app
COPY package.json bun.lock tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/frontend-panel/package.json apps/frontend-panel/
COPY apps/frontend-site/package.json apps/frontend-site/
RUN bun install --frozen-lockfile
COPY apps ./apps
RUN bun run --cwd apps/frontend-panel build && bun run --cwd apps/frontend-site build

FROM oven/bun:1.3.14-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production STATIC_ROOT=/app
COPY --from=build /app/package.json /app/bun.lock /app/tsconfig.base.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api ./apps/api
COPY --from=build /app/apps/frontend-panel/dist ./apps/frontend-panel/dist
COPY --from=build /app/apps/frontend-site/dist ./apps/frontend-site/dist
USER bun
EXPOSE 4100
CMD ["bun", "apps/api/src/main.ts"]
