# Build from the repo root (pnpm workspace):
#   docker build -f packages/server/Dockerfile -t depesh-server .
# One image serves everything on one origin (inbox.depesh.app): the API, /mcp, OAuth, /files and the built web app.
FROM node:26.13.1-alpine AS base
RUN npm i -g corepack@latest && corepack enable
WORKDIR /repo

# The web app talks to its own origin, so its build needs no URL baked in.
FROM base AS web
# Error reports to Sonar: the DSN and the commit are baked in; both empty = no reports.
ARG VITE_SENTRY_DSN
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN
ARG VITE_SENTRY_RELEASE
ENV VITE_SENTRY_RELEASE=$VITE_SENTRY_RELEASE
# Sonar audience site of depesh's own service; empty = no tracker, as in the self-hosted image.
ARG VITE_SONAR_WEBSITE_ID
ENV VITE_SONAR_WEBSITE_ID=$VITE_SONAR_WEBSITE_ID
# Source map upload: Sonar's URL, org and project are not secret; the token comes as a BuildKit secret so it
# never lands in a layer. No token = no upload.
ARG SENTRY_URL
ENV SENTRY_URL=$SENTRY_URL
ARG SENTRY_ORG
ENV SENTRY_ORG=$SENTRY_ORG
ARG SENTRY_PROJECT
ENV SENTRY_PROJECT=$SENTRY_PROJECT
COPY . .
RUN pnpm install --frozen-lockfile --filter @depesh/web...
RUN --mount=type=secret,id=sentry_auth_token \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token 2>/dev/null || true)" \
    pnpm --filter @depesh/web build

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
