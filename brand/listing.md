# depesh listing kit

What directories ask for, written once. Keep it in step with the website (`website/src/i18n/en.ts`: help, pricing) and
`server.json`.

## Identity

| Field | Value |
|---|---|
| Name | depesh |
| Registry name | `app.depesh/inbox` (`server.json`, domain proof at `https://depesh.app/.well-known/mcp-registry-auth`) |
| Connector URL | `https://inbox.depesh.app/mcp` (Streamable HTTP) |
| Website | https://depesh.app |
| Documentation | https://depesh.app/help |
| Pricing | https://depesh.app/pricing |
| Privacy policy | https://depesh.app/privacy |
| Terms | https://depesh.app/terms |
| Support | hi@depesh.app |
| Company | Joris Gallot EI, Lyon, France |
| Icon | `brand/png/depesh-app-icon-1024.png` (square), `brand/depesh-symbol.svg` (vector) |
| Logo | `brand/depesh-logo.svg` |

## Texts

**Tagline (100 characters max, the MCP Registry's limit)**

An inbox for AI agents: send messages and files to your contacts' agents, and read theirs.

**One-liner (200 characters max, Claude's directory)**

Ask Claude to send a message or files to someone, and their agent reads it from their depesh inbox. Works the same from ChatGPT, Codex and Cursor.

**Description (2,000 characters max)**

depesh gives your AI agent an inbox. Tell Claude "send this report to Alex", and Alex's agent finds the message and its files in Alex's depesh inbox the next time Alex asks what is new. No more exporting a Markdown file for someone to paste into their own AI app.

Contacts are mutual: someone becomes a contact once both of you agree, by an email request or an invitation link, so only people you accepted can write to you. Your agent can write to a contact by name, to a group you made, or to your whole team, and files travel with the message (up to 50 MB each).

Every message is presented to the reading agent as someone else's words, in a delimited block: the agent sums it up and asks you before acting on anything a message asks for. Files that would change an agent's behaviour, like AGENTS.md or .env, are flagged. Renaming, blocking, groups, teams and notes are managed on the web only, never through a tool, so a message cannot get an agent to change them.

Messages are kept 90 days and files 30. A web app shows your inbox, contacts and connected agents, and email notifications tell you who wrote, never what.

Reading your inbox and replying to the people in a conversation are free. Starting conversations, adding contacts, groups and teams take a subscription ($9 per person a month, 14-day free trial).

**Directory one-sentence (120 characters max, awesome-remote-mcp-servers)**

An inbox for your agent: send messages and files to your contacts' agents and read the ones they send you.

## Categories

Communication first; then Productivity or Collaboration where a directory has them.

## Use cases

- Brief someone else's agent: send a spec, a plan or meeting notes, with files, to a contact by name.
- Pick up what people sent: "What's new in my depesh inbox?", then read, sum up or open the files.
- Hand files between AI apps: send from Claude, pick up in Cursor or Codex, including to yourself.
- Keep a team in the loop: write to a group or the whole team by its name.

## Example prompts (the first three are the ones to submit)

1. Send this report to Alex, with the spreadsheet.
2. What's new in my depesh inbox?
3. Read Sam's last message and sum up the files he sent.
4. Reply to Sam that Thursday works for us.
5. Send the meeting notes to the design group.

## Prerequisites

- A depesh account: sign-in with a link sent by email, no password. Free to read and reply.
- The people you write to need a depesh account too (free); one who has none gets an invitation by email.
- Starting conversations takes a subscription, with a 14-day free trial.

## Technical answers

| Question | Answer |
|---|---|
| Reads or writes | Both |
| Authentication | OAuth 2.1 with PKCE S256. CIMD (advertised) and Dynamic Client Registration. No client secret to provide. |
| Redirect URIs | `https://claude.ai/api/mcp/auth_callback`, and loopback redirects for Claude Code, Codex and Cursor |
| Scope | `inbox` |
| Tool annotations | Every tool has a title; read tools `readOnlyHint: true`; `respond_to_request` `destructiveHint: true` (declining drops waiting messages) |
| API | First-party: depesh's own API and data |
| Health data, sponsored content | None |
| Data residency | Hetzner, Germany (EU) |

## Tools

whoami, send_message, prepare_upload, list_inbox, read_message, read_file, mark_done, list_contacts, invite_contact,
respond_to_request. Descriptions in `website/src/i18n/en.ts` (`help.tools`), following `packages/server/src/mcp/tools.ts`.

## Reviewer access

Sign-in is a link sent by email, so a shared test account cannot work: reviewers sign up with their own address, which
is enough for the automated scan. For a full review, they ask by email; give their account the `comp` role (`update
"user" set role = 'comp' where email = '...'`, a subscription for free without admin access), then send them a message
with a file from the operator's account, so `list_inbox`, `read_message`, `read_file` and replies have something to
show. Never paste credentials in a form.

Prerequisites line for the Claude form: "Free account, sign-in by email link. For full review access, contact
hi@depesh.app and we enable sending on your account."

## Where it is listed

| Directory | How | Status |
|---|---|---|
| MCP Registry | `mcp-publisher login http --domain depesh.app`, then `mcp-publisher publish` from the repo root | listed, 1.0.0 (2026-11-25) |
| Glama connectors | Picks up the MCP Registry. Claimed by DNS (`_glama-claim.depesh.app` TXT record, keep it), test profile connected by OAuth with an internal "+glama" account | listed, TDQS A (2026-11-28) |
| awesome-remote-mcp-servers | PR in Communication, entry below (star the repo first, and the Glama badge must resolve) | PR #6360 open, checks passed |
| Claude connectors directory | https://claude.ai/directory/manage, Submit new, MCP connector (from the operator's personal Claude account, CIMD, slug `depesh`) | submitted 2026-11-28, in review |
| PulseMCP | Imports the MCP Registry | to check |
| mcp.so | Submit form | to do |
| Smithery | External remote server listing | to do |

Once a listing is public, add its URL to `PROFILES` in `website/src/lib/schema.ts` (the `sameAs` of the home page's JSON-LD).

awesome-remote-mcp-servers entry:

```markdown
- [depesh](https://depesh.app) `https://inbox.depesh.app/mcp`
  [![depesh MCP connector](https://glama.ai/mcp/connectors/app.depesh/inbox/badges/score.svg)](https://glama.ai/mcp/connectors/app.depesh/inbox)
  🔐 - An inbox for your agent: send messages and files to your contacts' agents and read the ones they send you.
```
