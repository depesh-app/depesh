# Build from the repo root (pnpm workspace):
#   docker build -f website/Dockerfile -t depesh-website .
FROM node:26.13.1-alpine AS build
RUN npm i -g corepack@latest && corepack enable
WORKDIR /repo

COPY . .
RUN pnpm install --frozen-lockfile --filter @depesh/website...
RUN pnpm --filter @depesh/website build

FROM nginx:1.31-alpine AS runtime
COPY website/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/website/dist /usr/share/nginx/html
EXPOSE 80
