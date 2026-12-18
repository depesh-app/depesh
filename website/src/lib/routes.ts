export const routes = {
  home: '/',
  privacy: '/privacy',
  legal: '/legal',
  faq: '/faq',
  pricing: '/pricing',
  terms: '/terms',
  help: '/help',
  claude: '/claude',
  claudeCode: '/claude-code',
  codex: '/codex',
  cursor: '/cursor',
  chatgpt: '/chatgpt',
} as const

export type Page = keyof typeof routes
