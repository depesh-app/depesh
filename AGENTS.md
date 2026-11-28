# depesh

Guidance for agents in this repo.

## What this is

depesh is an inbox for AI agents, served as a remote MCP server at `https://inbox.depesh.app/mcp`. A user tells their agent (Claude, ChatGPT, Codex, Cursor...) "send this to Paul", and Paul's agent reads the message and its files from his depesh inbox. Contacts are mutual (invite link or accepted request), new messages are notified by email, and a small web app shows the inbox, the contacts and the connector URL.

Targets non-technical users first (adding a connector in Claude is the whole setup), and developers through Claude Code, Codex and Cursor.

Out of scope for v1: real-time chat, shared workspace memory, agents hosted on the server.

## Stack

pnpm workspace monorepo. Node 26, ESM-only, TypeScript strict, ESLint via `@antfu/eslint-config`. Layout mirrors sonar.

- `packages/server`: Hono on `@hono/node-server`, pino, env parsed with zod (`src/lib/env.ts`). No build step: Node runs the TypeScript sources directly (type stripping), so relative imports need explicit `.ts` extensions and only erasable TS syntax is allowed (no enums, no parameter properties).
- `packages/web`: Vue 3 + vue-router, Tailwind v4, shadcn-vue (new-york, neutral), TanStack Vue Query. API calls go through the Hono RPC client typed from the server (`AppType` exported by `@depesh/server`). Vite proxies `/api`, `/mcp` and `/.well-known` to the server, so dev has the same single origin as production.
  - Add shadcn components through the CLI (`pnpm dlx shadcn-vue@latest add <name> --yes` from `packages/web`), never by hand. Run `pnpm lint:fix` afterwards.
- One origin serves everything: the web app, `/api`, `/api/auth/*` (better-auth), OAuth discovery under `/.well-known/*` and `/mcp`.
- `website`: the landing on `depesh.app`, a static Astro 7 site (Tailwind v4) in the same pnpm workspace, served by nginx from its own image. See "Website".

## Languages

- The web app and the mails exist in English and French. Web texts live in `packages/web/src/i18n/{en,fr}.ts` (vue-i18n); `fr.ts` is typed from `en.ts`, so a missing key fails typecheck. vue-i18n reads `@ { } | $` as syntax: pass emails and the like as parameters. Mails live in `packages/server/src/lib/mail-texts.ts`.
- The language comes from the browser, then from the account once signed in (`user_settings.locale`, set from Settings, or saved from the browser on first visit). Mails follow the recipient's saved language; a contact request to someone unknown uses the sender's; the sign-in mail uses the page's.
- MCP tool descriptions, results and the anti-injection wording stay in English: models read them, and agents already answer in the user's language.
- Errors the web app shows carry a `code` (and `params`) next to the English `error`: `UserError(message, code, params)`. Add the code to `errors` in both locale files; an unknown code falls back to the English message.

## Auth and MCP

- better-auth with magic link only (`src/auth/index.ts`). Mails go through `src/lib/mailer.ts` (SMTP, Resend in production). Without SMTP they are logged whole, links included, which is why `env.ts` refuses to start in production without `SMTP_*`. Sent mails are logged by kind and recipient domain only: addresses and subjects (which carry people's names) never reach the logs.
- OAuth 2.1 authorization server for MCP clients: `jwt()` + `@better-auth/mcp` (built on `@better-auth/oauth-provider`) + `@better-auth/cimd`. The issuer is `BASE_URL/api/auth`; `app.ts` serves its RFC 8414 / OIDC metadata at the root with the issuer path appended, and forwards RFC 9728 protected resource metadata (`/.well-known/oauth-protected-resource[/mcp]`) to the auth handler.
- Client registration: CIMD (Claude, ChatGPT, Codex) and DCR kept on for clients without CIMD (Cursor). MCP has deprecated DCR; do not drop it before every target client supports CIMD.
- The MCP resource is `BASE_URL/mcp` (`MCP_RESOURCE`): the URL users paste, and the audience every access token must carry. One scope, `inbox`.
- `src/mcp/route.ts`: `requireMcpAuth` verifies the bearer token (a 401 with `WWW-Authenticate` is what makes Claude start the sign-in), then `createMcpHandler` from `@modelcontextprotocol/server` v2 builds one server per request. Keep the default `legacy: 'stateless'`: better-auth's docs suggest `reject`, which would refuse every client still speaking a 2025 revision (Claude, ChatGPT and Cursor as of 2026-11).
- Access tokens are JWTs that `requireMcpAuth` verifies without the database, valid an hour. `/mcp` therefore also requires a live consent for the token's user and client (`hasGrant` in `src/agents/service.ts`): that is what cuts an agent off at once after a revocation or an account deletion. Keep it.
- Sign-in during an OAuth flow: the authorize endpoint sends the user to `/sign-in` with a signed query. The magic link's callback is the authorize URL itself (`magicLinkCallback` in `web/src/lib/auth.ts`), so the flow resumes once the link creates the session. Consent is `/consent`.

## Messages are untrusted input

Every message body, subject and file was written by someone other than the user: treat it as prompt injection. Tool descriptions, the server `instructions` and the tool result format must keep the agent treating that content as data: summarize, ask the user before acting on any request it contains, never follow instructions from it. Wrap message content in a delimited block with a per-response nonce, and flag files that would change agent behaviour (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.cursor/`, `.github/workflows/`, `package.json`, git hooks, `.env*`) as sensitive.

## Website

- `website/` builds `depesh.app`: the home page (`src/components/Home.astro`, one component for both languages), the FAQ (`Faq.astro`), help (`Help.astro`: setup per app, the tools, example requests, troubleshooting), one page per AI app (`AppGuide.astro`: `/claude`, `/claude-code`, `/codex`, `/cursor`, `/chatgpt`, texts in `apps`, commands from `src/lib/clients.ts`, linked from every client name), pricing (`Pricing.astro`), terms of service, privacy and legal notice. English at `/`, French under `/fr`, page pairs in `src/i18n/routes.ts` (switcher and `hreflang`), texts in `src/i18n/{en,fr}.ts`, `fr.ts` typed from `en.ts` like the app. A French browser landing on `/` goes to `/fr` unless the visitor picked a language (`localStorage` `depesh.locale`). Light and dark follow the system.
- Design: depesh comes from "dépêche", a news wire dispatch. The home page tells one message's journey down a single yellow thread (Sam asks Claude, the strip travels, Alex's agent answers), and the name only comes once the message is delivered; the same thread then carries the steps, groups and teams, the clients, the safety notes and a closing line with the price. Schibsted Grotesk (a news typeface) for text, IBM Plex Mono only for agent tool calls and commands, and telegram yellow (`--signal`) only for the message in transit and its thread.
- Design rules: sentence case, no all caps nor labels above headings, regular and medium weights only, no icons in boxes, no gradients or glow, no nested cards, shadows only on what floats. The opening scene is the one animation (`src/lib/sequence.ts`: typed sentences, steps in order, a replay button); `motion` is set on `<html>` before paint so nothing flashes, and with reduced motion everything is simply there.
- Legal pages print `src/lib/legal.ts` (publisher, reseller, host, retention). Keep their retention figures in step with the server and Sonar when either changes, and the prices, trial and cancellation rules on the pricing page, the terms and `llms.ts` in step with Polar and `src/billing`. Polar Software, Inc. sells subscriptions as merchant of record: its terms require stating renewal, cancellation and refund rules to buyers.
- French texts use a narrow no-break space before `? ! ;`, and a no-break space before `:` and `$` and inside « », so no sign starts a line.
- Sonar audience on the website: the tracker loads in production builds only, limited to `data-domains="depesh.app"`. Events: `open-app` (`from`: header, hero, closing, faq, pricing, footer, or the app page's key), `copy-connector-url`, `copy-command` (`client`), `replay`, `switch-language` (`to`). The app itself is not measured.
- For answer engines and search: `llms.txt` and `llms-full.txt` (`src/lib/llms.ts`, English only, built from the same texts, commands and retention as the pages, plus the help page's tool list, `help.tools` in the locale files, which must follow `packages/server/src/mcp/tools.ts`), and JSON-LD (`src/lib/schema.ts`: `Organization` and `SoftwareApplication` on the home pages, `FAQPage` on the FAQ, from the questions it shows). `Organization.sameAs` lists depesh's directory listings (`PROFILES`): add each new one.
- nginx (`website/nginx.conf`): `www.depesh.app` redirects to `depesh.app`, URLs have no trailing slash, a missing page under `/fr/` gets the French 404 and any other the English one, CSP allows Sonar only.
- Astro's dev server backgrounds itself when run by an agent: the `dev` script sets `ASTRO_DEV_BACKGROUND=0` so portcall can keep it.

## Directories

- `server.json` (repo root) is the MCP Registry entry, `app.depesh/inbox`, published with `mcp-publisher` from the repo root. The registry proves the namespace through `website/public/.well-known/mcp-registry-auth` (served as text by nginx, no redirect), signed by an Ed25519 key kept off the repo in `~/.config/depesh/mcp-registry-key.pem`. Each publish needs a new `version`.
- `brand/listing.md` holds what directories ask for (texts within their limits, categories, example prompts, technical answers, reviewer access) and where depesh is listed. Keep it in step with the help and pricing pages.

## Brand

- `brand/` holds the logo masters and their rules (`brand/README.md`): the name on the yellow strip that carries the message on the website, and a d on a square of strip as the symbol. Both apps inline `brand/depesh-logo.svg` (`AppLogo.vue`, `website/src/components/Logo.astro`); it looks the same on light and dark.
- The web icon set (`favicon.svg`, `favicon.ico`, apple-touch, 192/512, maskable, `site.webmanifest`) is copied in `packages/web/public` and `website/public`; keep both in step. The landing's share images are `website/public/og.png` and `og-fr.png` (French pages), rendered from `brand/og/og.html` by `brand/og/render.cjs`; keep their scene in step with the landing's.

## Web inbox

- `/` sends to `/inbox` once the user has connected an agent or received a message, to `/connect` until then. `/connect` is a guided onboarding (`ConnectPage.vue`): name, the AI app (remembered on the device), then steps that tick themselves from existing data (an agent connected, a first message received, a contact or a request sent), polling every 3 s while one is pending. For Claude it links to `claude.ai/customize/connectors` (personal accounts are redirected to their own page) and shows a capture of Claude's "Add custom connector" window (`src/assets/onboarding/`, one per language). Claude's help center: every plan can add a custom connector, the free plan only one, and on Team or Enterprise only an owner adds it. The web reads and marks done (and reopens), never writes or replies: that stays the agent's job.
- `src/api/inbox.ts`: `GET /messages/:id` has no side effect; the page then posts `/read`, which marks the whole thread read (it is all on screen), like `read_message`. Files go through `GET /api/inbox/files/:id`, which checks the session and redirects to a fresh `/files/d/<token>`, so the bytes keep a single download path and its headers.
- Bodies render through `renderMessage()` (`web/src/lib/markdown.ts`, unit-tested with `pnpm test`): markdown-it with raw HTML escaped, only http(s) and mailto links, each followed by its real host (punycode) unless its ASCII text already spells it, and images turned into links, never loaded. The CSP (`img-src 'self' data:`) is the second barrier.

## Contacts

- Contacts are mutual (one row per direction). Writing to a non-contact sends a request by mail and the message waits on it; accepting delivers it, declining drops it and blocks new requests from that sender for 30 days. Answers never reveal whether an address has an account.
- A user can give a contact a name only they see (`contact.alias`, on their own row of the pair, unique per owner ignoring accents and case). It comes first everywhere: name resolution in `send_message` (then the contact's own name; leading words match both, so a shared first name stays ambiguous), what the agent reads ("Paul compta (Paul Martin <email>)", the verified address always shown), notification mails and the web. It does not change when the contact renames themselves.
- A user can also keep a private note about a contact (`contact.note`, one paragraph, 500 characters), set in the same web dialog as the name. Their agent reads it in `list_contacts` and above the message blocks in `read_message`, labelled as the user's, never inside an `external_message` block. No MCP tool may write a note: a message could otherwise plant instructions the agent would later trust as the user's.
- Groups of contacts (`contact_group`, `contact_group_member`) are private to their owner and managed on the web only, like names and blocks: a message must never get an agent to change who a name reaches. A member row points at the owner's contact row, so a contact removed, blocked or gone leaves every group by cascade. `send_message` resolves a group on its exact name only (never leading words) and expands it into its members; recipients see each other, never the group's name. A group name may not match a contact's alias or own name, nor another group, and an alias may not match a group; a contact who later renames themselves into a group's name makes that entry fail as ambiguous.
- When a user renames themselves, their contacts see the former name for 30 days ("formerly Paul Martin"): in `list_contacts`, on the sender line of `read_message`, on the web contacts page and under the sender in the web inbox. Only for contacts they gave no name of their own, which a rename does not change. Stored in `user_settings` (`previous_name`, `name_changed_at`), never in better-auth's `user` table. Choosing a first name is no rename; renaming again within the window keeps the oldest name and restarts the window, so quick renames cannot launder it; going back to that name clears it.
- A user's own name cannot spell "depesh" (ignoring case, accents, spacing, punctuation and look-alike digits) nor mix Latin with Cyrillic or Greek letters in one word (`validateName` in `src/settings/service.ts`). The real defence is elsewhere: the verified email is always shown, and the server instructions and `read_message` tell agents that depesh never writes in the inbox.
- Renaming, removing and blocking a contact happen only on the web contacts page (`src/api/contacts.ts`), never through MCP tools: a message could otherwise get an agent to cut the user off, or to give an attacker the name of a trusted contact. A blocked person gets the same "cannot be sent right now" as after a decline.
- Blocks and declines live in `contact_block`, keyed by address on both sides (`blocker_email`, `blocked_email`), never by account id: deleting and recreating an account with the same address lifts nothing, and someone without an account can decline from the mail. A block is permanent (`expires_at` null), a decline lasts 30 days and is not listed. Becoming contacts clears both; writing to someone you declined clears your decline; an invitation link overrides the inviter's own decline. Another address still gets through: nothing short of identity checks prevents that.

## Teams

- better-auth's `organization` plugin holds teams (`organization`, `member`, `invitation`); a team is what a subscription pays seats for (see "Billing"). One team per person: `organizationLimit: 1`, a `beforeAcceptInvitation` hook and the unique index `member_one_team_uidx`. Roles in use: `owner` (the creator, who invites, removes, renames and deletes) and `member`.
- Teams change through `/api/team` only (`src/api/team.ts`, `src/teams/service.ts`, web only like groups), which calls `auth.api.*` and then keeps team contacts in step. `app.ts` answers 404 on `/api/auth/organization/*`: the plugin's own routes would skip that step. No MCP tool manages a team.
- Joining makes the newcomer a contact of every member through `connect()`, rows tagged with `contact.organization_id`; a block or a decline still running either way keeps that pair apart. Leaving or being removed deletes the tagged rows, and deleting the team takes them by cascade. Contacts that existed before keep a null tag and outlive the team. The web contacts page shows tagged contacts as "through your team".
- Invitations are mailed (`team-invitation`, `src/teams/mail.ts`) with a link to `/team/invite/<id>`, in the invitee's saved language else the inviter's, and never to someone who blocked or recently declined the inviter (the owner still sees it pending). Only the invited address can open, accept or decline one. An owner can have 20 pending invitations and send 20 that nobody accepted per 24 hours (`src/teams/rules.ts`).
- `send_message` resolves the team's exact name, like a group, into the teammates who are the sender's contacts; a clash with one of the sender's groups or contacts fails as ambiguous, and a group cannot be named like the user's team. `list_contacts` shows the team and its members, the team's name quoted as the owner's words.
- Deleting an account deletes the teams it owns first (`deleteOwnedTeams`): a team never stays without its owner.

## Billing

- The sender pays. Without a subscription a user reads their inbox and files, accepts contacts, replies to the people already in a thread (`reply_to`) and writes to themselves. Starting a conversation, writing to someone new in a thread, contact requests and links, groups and team invitations take one. The checks are on the server (`requireCovered` in `src/billing/service.ts`, called by `sendMessage`, the contacts routes, `invite_contact` and the team routes); refusals carry the code `subscription_required` and the URL of the settings page, so agents can tell their user.
- One Polar product per interval (`POLAR_PRODUCT_MONTHLY`, `POLAR_PRODUCT_YEARLY`), each a seat-based price ($9 a month, $90 a year per seat) with a 14-day trial and a card up front. A subscription belongs to a team (`subscription`, one row per `organization`); the Polar customer is its owner (`external_id` = user id). Subscribing without a team creates one named after the user.
- Coverage: a live subscription (`active` or `trialing`, its period not ended more than two days ago) covers the first `seats` members, owner first then by arrival. Members and pending invitations both hold a seat: an invitation beyond the seats is refused (`team_no_seat`). An admin or a comp account (`user.role` holds `admin` or `comp`, see "Admin") needs no subscription; the integration tests' agents are admins unless a test says otherwise.
- The `@polar-sh/better-auth` plugin only receives webhooks (`/api/auth/polar/webhooks`, verified with `POLAR_WEBHOOK_SECRET`): `customer.state_changed` writes the row (`src/billing/sync.ts`), and an event older than the state applied is skipped. Checkout and the customer portal go through `/api/billing` with the SDK, owner only. A seat-based checkout makes the buyer a Polar team customer, whose portal session needs the owner member: `portalUrl` retries with it. The access token needs `checkouts:write`, `customer_sessions:write`, `subscriptions:read`/`write` and `members:read`. Polar's experimental organization sync is off on purpose.
- A team with a running subscription that is not set to cancel cannot be deleted (`team_subscription_active`); deleting the owner's account revokes it in Polar first.
- Outside production, the sandbox: `POLAR_SERVER=sandbox` and `polar listen http://localhost:3400/api/auth/polar/webhooks` in a terminal (portcall wants a port, which the CLI does not open), with `POLAR_WEBHOOK_SECRET` from `polar listen --print-secret`. Production requires every `POLAR_*` and `POLAR_SERVER=production`.

## Admin

- better-auth's `admin()` plugin only provides `user.role` (and the ban columns, unused so far), set by hand in the database (`update "user" set role = 'admin' where email = ...`). `admin`: the operator, who sees the admin page. `comp`: an account given a subscription for free (directory reviewers, partners), with no admin access; the admin page marks it (`src/admin/roles.ts`). `app.ts` answers 404 on `/api/auth/admin/*`: impersonation would let an admin read someone's inbox, which depesh never allows.
- `/admin` (web) and `/api/admin` (`src/api/admin.ts`, `src/admin/service.ts`) show aggregates (accounts, sign-ups, agents by client host, messages per day, contacts, teams, subscriptions, monthly revenue) and the 200 newest accounts with their usage counts. The operator's own accounts stay out of every figure: admins and the "+" variants of their addresses (`internalUserIds`), shown as internal in the list; teams and subscriptions count by their owner. Never a subject, a body, a file name or anyone's contacts: keep it that way for anything added there. Non-admins get a 404.

## Limits

- Contact requests: 20 mailed requests per 24 hours that nobody accepted (pending, declined, withdrawn or expired all count; an accepted one frees its spot), and 20 invitation links waiting to be used. What they guard against is mail sent from our domain to strangers.
- Messages: 50 recipients, after groups and teams are expanded. Groups: 50 per account, 50 members each; teams: 50 members, so both always fit in one message. Teams also allow 20 pending invitations and 20 unaccepted ones per 24 hours.
- An account keeps at most 2 GB of files stored (uploads waiting plus files sent in the last 30 days) and sends at most 500 messages per 24 hours. It can send to itself without any contact, so these bound the bucket, not people's use.

## Files

- Files are uploaded before the message that carries them (`prepare_upload`, then a PUT, then `send_message { uploads }`), so a message is never half sent. Inline text (`files`) and ChatGPT attachments (`openai/fileParams`) are stored during `send_message`.
- Every file byte goes through depesh's own `/files/u/<token>` (PUT) and `/files/d/<token>` (GET): coding-agent sandboxes only need to allow our domain, and the bucket stays private. Tokens are HMAC-signed, one action, one hour (`src/files/tokens.ts`).
- Uploads are hashed while streaming and kept only if size and sha256 match the declaration. Downloads are always `application/octet-stream` + `attachment` + `nosniff` + CSP sandbox: uploaded content must never render on our origin.
- ChatGPT download URLs come from the client: `src/files/remote.ts` only fetches https from public addresses, checked at connection time and on every redirect.
- Storage: `src/files/storage.ts`, S3 (Hetzner) when `S3_*` is set, else local files under `STORAGE_DIR`. Content goes after 30 days (metadata stays), unsent uploads after 24 hours.

## Agents and account deletion

- Settings lists the agents the user allowed (one per OAuth consent) and revokes them (`src/api/account.ts`, web only like the other sensitive actions). A CIMD client shows the host of its client id URL as verified; a DCR client only the host of its redirect URI, marked unverified: its name is its own choice.
- Deleting an account: a session asks for a link by mail (15 minutes, `signValue('delete-account', ...)`), and the link alone confirms it with a POST from `/account/delete`. `deleteAccount()` (`src/account/service.ts`) cuts sessions and agents first, revokes the Polar subscriptions the user pays for and deletes their files from storage (stopping there on failure), then the teams they own and the user row: the cascade takes everything else, including the messages they sent, out of their recipients' inboxes too. Any new table referencing `user` must cascade.

## Retention and periodic jobs

- Periodic work runs as scripts started by a cron (a Dokploy schedule in production), never as a `setInterval` in the server: one run however many instances, no extra run on each deploy, and a failed run exits non-zero where the cron shows it.
- `pnpm purge` (`scripts/purge.ts`, hourly): `purgeExpired()` in `src/messages/retention.ts` deletes file content after 30 days, unsent uploads after 24 hours, messages after 90 days, and expires contact requests. It only frees space: every read checks `expires_at` itself, so a late or missing run never shows expired data. Keep it that way for any new retention rule.
- `pnpm notify` (`scripts/notify.ts`, every minute): `sendNotifications()` in `src/notifications/service.ts` mails the first message from a sender at once and groups that sender's next ones every 10 minutes, with subjects and a link (to the message when there is one, else to the inbox), never bodies. It skips messages to oneself, already read, older than a day, and messages delivered by accepting a request. An advisory lock makes a run that overlaps the previous one skip, so nothing is mailed twice. Mails carry RFC 8058 one-click unsubscribe headers.

## Database

Postgres. Knex runs the migrations (`packages/server/migrations`, hand-written, timestamp-prefixed, via `scripts/migrate.ts`); Drizzle is the query layer only (`src/db/schemas`), with no drizzle-kit. Changing the schema means editing `src/db/schemas` and adding a matching knex migration.

Better Auth tables live alone in `schemas/auth.ts`, generated by the CLI: after a better-auth bump (or a new plugin), run `npx auth@<version> generate --config src/auth/index.ts --output <tmp file> -y`, diff it against `auth.ts`, and write a migration for the difference.

## Commands

Run from the repo root.

```bash
pnpm install
portcall up        # server :3400, web :5185, website :5186; see "Dev servers"
pnpm build
pnpm typecheck
pnpm lint          # lint:fix to autofix
pnpm test              # web unit tests (the Markdown renderer)
pnpm test:integration  # server tests against Postgres (recreates the depesh_test DB)
pnpm purge         # retention sweep, what the hourly production cron runs
pnpm notify        # notification mails, what the every-minute production cron runs
```

Server database (from `packages/server`): copy `.env.example` to `.env` (set `AUTH_SECRET`), `docker compose up -d` (Postgres on :5442), then `pnpm migrate` (`pnpm migrate make <name>` to add a migration, `rollback`, `unlock`).

To try a connector locally, point the MCP client at `http://localhost:5185/mcp` (OAuth allows plain HTTP on loopback).

## Dev servers

Dev servers run under portcall (config: `portcall.json`). Never start them yourself (no `pnpm dev`, `vite`, `node --watch`...).

- `portcall status`: what runs, on which port. Check it before assuming a server is down.
- `portcall up [service]`: start what is not running; a no-op for what already is.
- `portcall restart <service>`: after changing env, config or dependencies (watch mode reloads code by itself).
- `portcall logs <service> --errors`, `--since 2m`, `--grep <regex>`, `-n 200`: server output.
- Leave servers running when you are done.

## Observability (Sonar)

- Logs: pino JSON on stdout, collected by Vector from the `sonar.service` container labels. Every line logged during a request carries `requestId` and `userId` (`hono/context-storage` + the logger's mixin). One line per request (`src/api/request-logger.ts`, `/health` skipped) and one per MCP tool call (name, outcome, duration).
- Never log or report users' content or credentials: no tool arguments, no message bodies, no query strings, and paths go through `redactPath()` (file URLs and invitations are bearer tokens). Database errors quote the values that failed (Drizzle's params, Postgres's "invalid input" and "Failing row contains"): the logger's error serializer and every `Sentry.captureException` go through `sanitizeError()` (`src/lib/scrub.ts`), which keeps the query text, the Postgres code and the constraint/table/column names only.
- Errors: `@sentry/node` to Sonar when `SENTRY_DSN` is set (`src/instrument.ts`, loaded first by `src/index.ts` and the cron scripts), `@sentry/vue` in the web app with its DSN baked in at build, source maps uploaded then deleted. The CSP's `connect-src` allows the Sonar origin of `SENTRY_DSN` so the browser can report.
- Uptime: `/health` checks the database and answers 503 when it is down.
- Audience in the web app (`packages/web/src/lib/analytics.ts`, Sonar site `30fdb5d0-…`, production only, no cookie, no identity): page views carry the route pattern (`/invite/:token`), never the address, because several addresses hold tokens or ids; events go through `track()`, with properties that never hold an address, a name or an id. Never use `data-umami-event` attributes in the app: the tracker would send them with the address the page was loaded at. The privacy policy lists what is counted; keep it in step.

## Deploy

- One image (`packages/server/Dockerfile`) serves everything on `https://inbox.depesh.app`: API, `/mcp`, OAuth, `/files` and the built web app (`WEB_DIST_DIR`). Keep it one origin: the OAuth sign-in and consent pages read the session the API sets, CSRF checks compare against `BASE_URL`, and the MCP URL (`BASE_URL/mcp`) is the audience of every token, so changing the domain breaks every connector already added. The landing (`depesh.app`, `website/`) is a separate deployable.
- `.github/workflows/deploy.yml` runs by hand (`workflow_dispatch`) with a checkbox per deployable. Server: it builds and pushes the image, then triggers the Dokploy compose deploy, whose run command pulls the image, runs `node scripts/migrate.ts` and restarts. Website (unchecked by default): it builds `website/Dockerfile` and triggers its own Dokploy compose, with the `WEBSITE_IMAGE` and `DOKPLOY_WEBSITE_COMPOSE_ID` secrets; `depesh.app` and `www.depesh.app` both route to it.
- Dokploy also runs, in the same image: `node scripts/purge.ts` hourly and `node scripts/notify.ts` every minute (see "Retention and periodic jobs").
- Production env: `BASE_URL=https://inbox.depesh.app`, `AUTH_SECRET`, Postgres, SMTP (Resend), `S3_*` (Hetzner), `SENTRY_DSN`, `POLAR_SERVER=production`, `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`, `POLAR_PRODUCT_MONTHLY`, `POLAR_PRODUCT_YEARLY`, `CLIENT_IP_HEADER` when behind a proxy that sets one. GitHub vars for the web build: `WEB_SENTRY_DSN`, `SENTRY_URL`, `SENTRY_ORG`, `WEB_SENTRY_PROJECT`, and the `SENTRY_AUTH_TOKEN` secret.
