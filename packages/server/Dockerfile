# Build from the repo root (pnpm workspace):
#   docker build -f packages/server/Dockerfile -t depesh-server .
# One image serves everything on one origin (inbox.depesh.app): the API, /mcp, OAuth, /files and the built web app.
FROM node:26.13.1-alpine AS base
RUN npm i -g corepack@latest && corepack enable
WORKDIR /repo

# The web app talks to its own origin, so its build needs no URL baked in.
FROM base AS web
COPY . .
RUN pnpm install --frozen-lockfile --filter @depesh/web...
RUN pnpm --filter @depesh/web build

FROM base AS deps
COPY . .
RUN pnpm install --frozen-lockfile --prod --filter @depesh/server...

# No build step: Node runs the server's TypeScript sources directly (type stripping).
FROM node:26.13.1-alpine AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV WEB_DIST_DIR=/repo/packages/web/dist
WORKDIR /repo
COPY --from=deps /repo/node_modules ./node_modules
COPY --from=deps /repo/packages/server ./packages/server
COPY --from=web /repo/packages/web/dist ./packages/web/dist
WORKDIR /repo/packages/server
# Local attachment storage (STORAGE_DIR) until S3_* is set: a volume mounted here takes this owner.
RUN mkdir -p .data && chown node:node .data
USER node
EXPOSE 3000

# Also in this image, run by Dokploy: `node scripts/migrate.ts` at deploy, `node scripts/purge.ts` hourly,
# `node scripts/notify.ts` every minute.
CMD ["node", "src/index.ts"]
