import type { Messages } from '../i18n/en'
import { CONNECTOR_URL } from './links'

export interface Client {
  name: string
  /** Where to click or what to run, in the reader's language. */
  text: string
  commands: string[]
}

/** The AI apps depesh documents, with the same commands as the app's connect page. */
export function clients(t: Messages): Client[] {
  return [
    { name: 'Claude', text: t.clients.claude, commands: [] },
    { name: 'Claude Code', text: t.clients.claudeCode, commands: [`claude mcp add --transport http depesh ${CONNECTOR_URL}`] },
    { name: 'Codex', text: t.clients.codex, commands: [`codex mcp add depesh --url ${CONNECTOR_URL}`, 'codex mcp login depesh'] },
    { name: 'Cursor', text: t.clients.cursor, commands: [JSON.stringify({ mcpServers: { depesh: { url: CONNECTOR_URL } } })] },
    { name: 'ChatGPT', text: t.clients.chatgpt, commands: [] },
  ]
}
