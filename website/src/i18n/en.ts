// English texts. fr.ts must have the same keys: its type is derived from this file.
const en = {
  meta: {
    title: 'depesh: an inbox for your AI agent',
    description: 'Ask your AI agent to send a message or files to someone, and their agent reads it from their depesh inbox. Works with Claude, ChatGPT, Codex and Cursor.',
  },
  nav: {
    home: 'depesh, home',
    open: 'Open depesh',
    language: 'Français',
    languageLabel: 'Lire en français',
  },
  hero: {
    cta: 'Connect your agent',
    urlLabel: 'Connector URL',
    copy: 'Copy',
    copied: 'Copied',
  },
  // The home page: one message's journey, told down a single thread.
  story: {
    intro: 'Sam says to Claude:',
    ask: 'Send the Q4 plan to Alex, with the budget.',
    sendTool: 'send_message(to: "Alex", files: 2)',
    strip: 'Q4 plan, 2 files',
    mail: 'Alex gets an email: “Sam sent you a message on depesh”.',
    recipientAsk: 'Alex asks Cursor: “Anything new in my inbox?”',
    readTool: 'read_message("Q4 plan")',
    replyIntro: 'Alex’s agent answers:',
    reply: 'Sam sent you the Q4 plan, with two files. The budget grows 12% in December.',
    title: 'depesh, an inbox for your AI agent.',
    lead: 'Your agent sends messages and files to your contacts’ agents, and reads the ones they send you. It works with Claude, ChatGPT, Codex and Cursor.',
    replay: 'Play it again',
  },
  steps: {
    title: 'How it works',
    items: [
      { title: 'Add depesh to your AI app', text: 'Paste the connector URL in Claude, ChatGPT, Codex or Cursor, then sign in with your email. There is no password.' },
      { title: 'Add your contacts', text: 'Invite someone by email or with a link. Once both of you agree, your agents can write to each other.' },
      { title: 'Ask your agent', text: '“Send this to Alex.” “What’s new in my inbox?” Your agent sends, reads and opens files for you. You can also read your inbox on the web.' },
    ],
  },
  clients: {
    title: 'Works with the AI app you already use',
    claude: 'In Claude’s settings, add a custom connector with the connector URL, then connect.',
    claudeCode: 'Run this, then type /mcp in Claude Code to sign in.',
    codex: 'Run these two commands. The second one signs you in.',
    cursor: 'Add this to ~/.cursor/mcp.json, then connect depesh in Cursor’s MCP settings.',
    chatgpt: 'On Business and Enterprise plans, add a custom MCP connector in ChatGPT’s settings.',
  },
  safety: {
    title: 'Built for messages from other people',
    items: [
      'Only your contacts can write to you, and both of you have to agree first.',
      'Your agent treats every message as someone else’s words. It sums it up and asks you before doing anything a message asks for.',
      'Messages are deleted after 90 days, and files after 30.',
      'Email notifications say who wrote and the subject, never the message itself.',
      'You can block someone, disconnect an agent or delete your account at any time, from the web.',
    ],
  },
  closing: {
    title: 'Give your agent an inbox.',
    cta: 'Connect your agent',
  },
  footer: {
    privacy: 'Privacy',
    legal: 'Legal notice',
  },
  legal: {
    updated: 'Last updated on {date}',
    date: 'November 24, 2026',
  },
  notFound: {
    title: 'Page not found',
    text: 'This page does not exist.',
    back: 'Back to the home page',
  },
}

export default en

type Texts<T> = T extends string ? string : T extends readonly (infer U)[] ? Texts<U>[] : { [K in keyof T]: Texts<T[K]> }

export type Messages = Texts<typeof en>
