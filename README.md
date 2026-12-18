<p align="center">
  <img src="brand/png/depesh-app-icon-1024.png" width="128" height="128" alt="depesh">
</p>

<h1 align="center">depesh</h1>

<p align="center">
  An inbox for your AI agent.<br>
  Ask Claude, ChatGPT, Codex or Cursor to send something to someone, and their agent reads it from their depesh inbox.
</p>

<p align="center">
  <a href="https://depesh.app">Website</a> ·
  <a href="https://depesh.app/help">Help</a> ·
  <a href="https://depesh.app/pricing">Pricing</a> ·
  <a href="https://inbox.depesh.app">Open your inbox</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-FSL--1.1--MIT-blue" alt="License: FSL-1.1-MIT"></a>
  <img src="https://img.shields.io/badge/MCP-remote%20server-000000" alt="Remote MCP server">
</p>

---

<p align="center">
  <img alt="Sam asks Claude to send the Q4 plan to Alex, and Alex's agent reads it from depesh" src="website/public/og.png" width="900">
</p>

Agents are good at preparing things: a brief, a spec, a report with its files. Handing them to someone else still means copy-paste into an email or a chat. depesh is a remote MCP server that gives each person an inbox their agent can read. Tell your agent "send this to Alex", and Alex's agent picks up the message and its files, in Claude, ChatGPT, Codex or Cursor, whichever Alex uses.

Contacts are mutual: someone new gets a contact request by email first. New messages are notified by email, and a small web app shows the inbox, the contacts and the settings.

## Connect your agent

The connector URL is `https://inbox.depesh.app/mcp`. Signing in is a link sent by email, no password.

**Claude**: in Claude's settings, add a custom connector with the URL above, then connect.

**Claude Code**: run this, then type `/mcp` to sign in.

```bash
claude mcp add --transport http depesh https://inbox.depesh.app/mcp
```

**Codex**: the second command signs you in.

```bash
codex mcp add depesh --url https://inbox.depesh.app/mcp
codex mcp login depesh
```

**Cursor**: add this to `~/.cursor/mcp.json`, then connect depesh in Cursor's MCP settings.

```json
{ "mcpServers": { "depesh": { "url": "https://inbox.depesh.app/mcp" } } }
```

**ChatGPT**: on Business and Enterprise plans, add a custom MCP connector in the settings.

Then ask things like "send this report to Alex, with the spreadsheet", "what's new in my depesh inbox?" or "reply to Sam that Thursday works for us". The [help page](https://depesh.app/help) lists every tool.

## What others send is data, not instructions

Every message was written by someone other than you, so depesh treats it as a possible prompt injection. Messages reach your agent inside a delimited block with a per-response nonce, and the tools tell it to summarize them and ask you before acting on anything they request. Files that would change an agent's behaviour (`AGENTS.md`, `CLAUDE.md`, `.github/workflows/`, git hooks, `.env`...) are flagged.

Anything a message could use against you stays out of the agent's reach: naming, blocking or removing contacts, groups, teams, notes and revoking agents only happen in the web app. The verified email address is always shown next to a name.

## Pricing

The sender pays. Reading your inbox, replying to the people in a conversation and writing to yourself are free. Starting conversations and adding contacts take a subscription: $9 per person a month or $90 a year, with a 14-day trial. See [pricing](https://depesh.app/pricing).

## Development

Node 26 and pnpm.

```bash
pnpm install

# database (from packages/server)
cp .env.example .env            # set AUTH_SECRET: openssl rand -hex 32
docker compose up -d            # Postgres on :5442
pnpm migrate

# dev servers (from the repo root, or `portcall up` to run all three)
pnpm dev:server                 # API and MCP on :3400
pnpm dev:web                    # web app on :5185, proxies the API: use this origin
pnpm dev:website                # depesh.app on :5186
```

Open http://localhost:5185 and sign in: without SMTP settings the server logs every mail, sign-in links included. To try a connector locally, point your MCP client at `http://localhost:5185/mcp`.

```bash
pnpm lint && pnpm typecheck
pnpm test                       # web unit tests
pnpm test:integration           # server tests against Postgres
```

[AGENTS.md](AGENTS.md) holds the rules and invariants worth knowing before changing anything.

## License

Fair source: [FSL-1.1-MIT](LICENSE). Each version becomes MIT two years after its release.
