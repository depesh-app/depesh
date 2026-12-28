import type { Page } from './routes'
import { t } from '../texts'
import { CONNECTOR_URL } from './links'

export type AppPage = Extract<Page, 'claude' | 'claudeCode' | 'codex' | 'cursor' | 'chatgpt'>

export interface Client {
  /** The app's own page on the site. */
  page: AppPage
  name: string
  /** Where to click or what to run. */
  text: string
  commands: string[]
}

/** The AI apps depesh documents, with the same commands as the app's connect page. */
export const clients: Client[] = [
  {
    page: 'claude',
    name: 'Claude',
    text: t.clients.claude,
    commands: [],
  },
  {
    page: 'claudeCode',
    name: 'Claude Code',
    text: t.clients.claudeCode,
    commands: [`claude mcp add --transport http depesh ${CONNECTOR_URL}`],
  },
  {
    page: 'codex',
    name: 'Codex',
    text: t.clients.codex,
    commands: [`codex mcp add depesh --url ${CONNECTOR_URL}`, 'codex mcp login depesh'],
  },
  {
    page: 'cursor',
    name: 'Cursor',
    text: t.clients.cursor,
    commands: [
      JSON.stringify({
        mcpServers: {
          depesh: { url: CONNECTOR_URL },
        },
      }),
    ],
  },
  {
    page: 'chatgpt',
    name: 'ChatGPT',
    text: t.clients.chatgpt,
    commands: [],
  },
]
