# syntax=docker/dockerfile:1

FROM oven/bun:1.4.0-slim AS deps
WORKDIR /app

COPY package.json bun.lock ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json

RUN bun install --frozen-lockfile

FROM oven/bun:1.4.0-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

COPY --from=deps --chown=bun:bun /app/node_modules ./node_modules
COPY --chown=bun:bun package.json tsconfig.base.json ./
COPY --chown=bun:bun packages/shared ./packages/shared
COPY --chown=bun:bun apps/api ./apps/api
COPY --from=deps --chown=bun:bun /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=deps --chown=bun:bun /app/apps/api/node_modules ./apps/api/node_modules

USER bun

EXPOSE 4000

HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=5 \
  CMD bun -e "fetch('http://127.0.0.1:4000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["bun", "apps/api/src/index.ts"]
