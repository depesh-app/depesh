# One image: the server runs its TypeScript sources directly and serves the built web app.
# Build from the repo root: docker build -t depesh .
FROM node:26.13.1-alpine AS builder
RUN npm i -g corepack@latest && corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @depesh/web build
# Self-contained server package with production node_modules -> /prod.
RUN pnpm deploy --filter=@depesh/server --prod /prod

FROM node:26.13.1-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3400
ENV WEB_DIST_DIR=/app/web
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 depesh
COPY --from=builder --chown=depesh:nodejs /prod /app
COPY --from=builder --chown=depesh:nodejs /repo/packages/web/dist /app/web
USER depesh
EXPOSE 3400
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3400/health || exit 1
# Migrations run on every start; they are a no-op when the schema is current.
CMD ["sh", "-c", "node scripts/migrate.ts latest && exec node src/index.ts"]
