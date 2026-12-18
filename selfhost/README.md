# Self-hosting depesh

Run your own depesh with one `docker compose`: Postgres, the server (API, MCP, sign-in, files and the web app on one origin) and the jobs that send notification mails and delete expired data. A self-hosted instance sells nothing: everyone on it can send, with no subscription.

An instance is on its own: its users write to each other, not to people on inbox.depesh.app or on another instance. It suits a team that wants its agents' messages on its own servers.

## Quickstart

The image is prebuilt, so there is nothing to clone or compile:

```bash
mkdir depesh && cd depesh
base=https://raw.githubusercontent.com/depesh-app/depesh/main/selfhost
curl -fsSLO "$base/docker-compose.yml"
curl -fsSL -o .env "$base/.env.example"
# edit at least PUBLIC_URL, AUTH_SECRET, POSTGRES_PASSWORD and SMTP_*
docker compose up -d
```

Open `PUBLIC_URL` (default http://localhost:8080) and sign in with your email: depesh sends a sign-in link, there are no passwords. Then connect an AI app to `PUBLIC_URL/mcp`, as the [help page](https://depesh.app/help) shows for the hosted service.

## What's here

- `docker-compose.yml`: Postgres, a one-shot `migrate`, the `server` and the `jobs`.
- `.env.example`: all the configuration.
- `docker-compose.build.yml`: optional override to build the image from a clone instead of pulling it:

  ```bash
  docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
  ```

The image is `ghcr.io/depesh-app/depesh`, for `linux/amd64` and `linux/arm64`. `DEPESH_VERSION` in `.env` picks the tag.

## Configuration (`.env`)

| Var | Required | Notes |
| --- | --- | --- |
| `DEPESH_VERSION` | no | Image tag (default `latest`). Pin a version to choose when to upgrade. |
| `PUBLIC_URL` | yes | The URL people reach depesh at. See below before picking it. |
| `HTTP_PORT` | no | Host port the server binds to (default 8080). |
| `AUTH_SECRET` | yes | At least 32 characters: `openssl rand -hex 32`. |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | yes | Database credentials. |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_FROM` | yes | Sign-in links and notifications go by email; the server does not start without them. `SMTP_USER` / `SMTP_PASS` when your provider asks. |
| `S3_*` | no | An S3-compatible bucket for files instead of the local volume. Set all five. |
| `CLIENT_IP_HEADER` | no | The header your proxy puts the client's IP in, when it is not `X-Forwarded-For`. |
| `SENTRY_DSN` | no | Error reports to your own Sentry-compatible server. |
| `LOG_LEVEL` | no | `info` by default. |

## `PUBLIC_URL`, domain and HTTPS

AI apps connect to `PUBLIC_URL/mcp`, and every sign-in token they get is issued for that URL. Pick it once: changing it later disconnects every agent, and everyone has to add the connector again.

Outside localhost it must be https, which OAuth requires. Put the server behind your TLS proxy (Caddy, Traefik, nginx, a load balancer...) forwarding to `HTTP_PORT`, and keep it on its own origin (`https://depesh.example.com`, not a sub-path). The proxy should pass `X-Forwarded-For`, or name its own header in `CLIENT_IP_HEADER`, so sign-in rate limits count per person.

## Jobs

The `jobs` service sends notification mails every minute (the first message from someone at once, the next ones grouped every 10 minutes) and runs the retention sweep every hour: messages are deleted after 90 days, files after 30, unsent uploads after 24 hours. To run one by hand:

```bash
docker compose exec jobs node scripts/notify.ts
docker compose exec jobs node scripts/purge.ts
```

## Admin

The admin page (`PUBLIC_URL/admin`) shows usage figures, never anyone's messages. Make yourself an admin once you have signed in:

```bash
docker compose exec postgres psql -U depesh -d depesh -c "update \"user\" set role = 'admin' where email = 'you@example.com'"
```

## Upgrades

```bash
docker compose pull
docker compose up -d
```

Migrations run on start. With `DEPESH_VERSION` pinned, bump it in `.env` first.

## Backups

Two volumes hold all the state:

- `depesh-db`: the Postgres database.
- `depesh-files`: the files people send, unless you use S3.

Back them up with your usual volume backups, or `pg_dump` for the database.
