FROM oven/bun:1.2-alpine
WORKDIR /app
COPY server.ts ./
COPY site ./site
USER bun
CMD ["bun", "server.ts"]
