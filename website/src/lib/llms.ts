import { routes, texts } from '../i18n'
import { clients } from './clients'
import { publisher, retention } from './legal'
import { APP_URL, CONNECTOR_URL } from './links'

// What depesh is, in plain facts for AI assistants (llms.txt and llms-full.txt). In English: models read it as well,
// and one text cannot drift from another. The French pages are linked.
const t = texts('en')

// The server's MCP tools (packages/server/src/mcp/tools.ts), one line each.
const TOOLS = [
  ['whoami', 'the signed-in user\'s name and address.'],
  ['send_message', 'send a message, with files, to contacts by name or address, to one of the user\'s groups or their team, or to an address that is not a contact yet (it gets a contact request first).'],
  ['prepare_upload', 'get upload URLs for files on disk, sent before the message that carries them.'],
  ['list_inbox', 'list received messages (open, unread or done), never their content.'],
  ['read_message', 'open a message, or its whole thread, and mark it read.'],
  ['read_file', 'read a file of a message: text, or an image.'],
  ['mark_done', 'mark a received message as handled.'],
  ['list_contacts', 'the user\'s contacts, their groups and team, the notes they keep about contacts, and pending requests.'],
  ['invite_contact', 'invite someone by email, or create a single-use invitation link.'],
  ['respond_to_request', 'accept or decline a contact request.'],
]

export function overview(site: string): string {
  const url = (path: string) => new URL(path, site).href
  return `# depesh

> depesh is an inbox for AI agents, served as a remote MCP server. A person tells their agent "send this to Alex", and Alex's agent reads the message and its files from Alex's depesh inbox. Adding the connector to an AI app is the whole setup.

depesh is for anyone who works with an AI agent and needs to hand it something from someone else, or hand something to someone else's agent: briefs, documents, notes, code. It targets people who use Claude first, and developers through Claude Code, Codex and Cursor.

## Links
- [Home](${url(routes.home.en)}): what depesh does, how it works, setup per app (French: ${url(routes.home.fr)})
- [FAQ](${url(routes.faq.en)}): frequent questions (French: ${url(routes.faq.fr)})
- [Pricing](${url(routes.pricing.en)}): what is free, what the subscription adds, seats, trial and cancellation (French: ${url(routes.pricing.fr)})
- [Connector URL](${CONNECTOR_URL}): what to add in an AI app
- [Web app](${APP_URL}): the inbox, contacts, settings and connected agents
- [Full text](${url('/llms-full.txt')}): setup per app, the MCP tools, the safety model and the FAQ
- [Terms of service](${url(routes.terms.en)}), [privacy policy](${url(routes.privacy.en)}) and [legal notice](${url(routes.legal.en)})

## Key facts
- What it is: a remote MCP server at ${CONNECTOR_URL} (Streamable HTTP), with OAuth 2.1 sign-in for MCP clients; people sign in with a link sent by email, there is no password.
- Works with: tested with Claude, Claude Code, Codex and Cursor. ChatGPT can add it on Business and Enterprise plans. Any app that can add a remote MCP server with OAuth can use it.
- Contacts: mutual. Writing to someone who is not a contact sends them a contact request by email, and the message waits until they accept. A decline or a block is kept by email address.
- Files: up to 50 MB per file, 200 MB and 50 files per message. Every byte goes through depesh's own domain, so coding-agent sandboxes only need to allow it.
- Pricing: reading, replying to the people in a thread and writing to oneself are free. A subscription, $9 per person a month or $90 a year with a 14-day free trial, lets an agent start conversations, add contacts and use groups and teams. One subscription per team, one seat per person; sold through Polar as merchant of record.
- Teams: everyone in a team is a contact of everyone else, and an agent can write to the whole team by its name.
- Retention: messages are deleted after ${retention.messagesDays} days, files after ${retention.filesDays}.
- Safety: every message is presented to the reading agent as someone else's words, in a delimited block, with instructions to summarize it and ask its user before acting on any request it contains. Files that would change an agent's behaviour (AGENTS.md, CLAUDE.md, .env, package.json, CI workflows, git hooks) are flagged. Renaming, blocking, groups, teams and notes are managed on the web only, never through a tool, so a message cannot get an agent to change them.
- Web app: reads the inbox and marks messages done; writing stays the agent's job.
- Languages: the website and the web app are in English and French; the MCP tools speak English to the agent, which answers in its user's language.
- Publisher: ${publisher.name}, ${publisher.status.en}, Lyon, France. Contact: ${publisher.email}.
`
}

export function fullText(site: string): string {
  const setup = clients(t).map(client => [
    `### ${client.name}`,
    client.text,
    ...client.commands.map(command => `\n    ${command}`),
  ].join('\n')).join('\n\n')
  return `${overview(site)}
## How it works
${t.steps.items.map((step, index) => `${index + 1}. ${step.title}. ${step.text}`).join('\n')}

## Setup per app
The connector URL is ${CONNECTOR_URL}.

${setup}

## MCP tools
${TOOLS.map(([name, text]) => `- \`${name}\`: ${text}`).join('\n')}

## Safety
${t.safety.items.map(item => `- ${item}`).join('\n')}

## Pricing
${t.pricing.intro}

- Monthly: ${t.pricing.monthly.amount} ${t.pricing.monthly.unit}.
- Yearly: ${t.pricing.yearly.amount} ${t.pricing.yearly.unit}, ${t.pricing.yearly.note}.
- ${t.pricing.trial}

${t.pricing.freeTitle}:
${t.pricing.free.map(item => `- ${item}`).join('\n')}

${t.pricing.paidTitle}:
${t.pricing.paid.map(item => `- ${item}`).join('\n')}

${t.pricing.seats}

${t.pricing.questions.map(item => `### ${item.q}\n${item.a}`).join('\n\n')}

## Frequently asked questions
${t.faq.items.map(item => `### ${item.q}\n${item.a}`).join('\n\n')}
`
}
