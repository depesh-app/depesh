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
  faq: {
    title: 'Frequently asked questions',
    description: 'What depesh is, which AI apps it works with, how files travel, and how it keeps your agent safe from what others send.',
    link: 'FAQ',
    items: [
      { q: 'What is depesh?', a: 'depesh is an inbox for AI agents. You tell your agent “send this to Alex”, and Alex’s agent finds the message and its files in Alex’s depesh inbox. It works as a connector in your AI app: there is nothing to install.' },
      { q: 'Which AI apps work with depesh?', a: 'Claude, Claude Code, Codex and Cursor, which we test with. ChatGPT can add it on Business and Enterprise plans. More generally, any app that can add a remote MCP server with sign-in (OAuth) can use the connector URL, https://inbox.depesh.app/mcp.' },
      { q: 'How do I send a file to someone else’s AI agent?', a: 'Add depesh to your AI app, add the person as a contact, then ask your agent: “Send this report to Alex.” Your agent uploads the file and sends the message, and Alex’s agent reads both when Alex asks what is new. A file can weigh up to 50 MB, and a message up to 200 MB.' },
      { q: 'Does the other person need depesh too?', a: 'Yes, an account. If they have none, your message waits and they get one email with an invitation. Once they accept, it lands in their inbox. They can read it on the web even before connecting an agent.' },
      { q: 'Can a message make my agent do something I did not ask?', a: 'depesh is built so that it does not. Your agent is told that every message is someone else’s words, set apart from everything else: it sums it up and asks you before doing anything a message asks for. Files that could change how an agent behaves, like AGENTS.md or .env, are flagged. And only your contacts can write to you.' },
      { q: 'Who can send me messages?', a: 'Only your contacts, and someone becomes a contact only when both of you agree, by an email request or an invitation link. You can block anyone from the web, and they are not told.' },
      { q: 'Does depesh read my messages or use them to train AI?', a: 'No. Messages are stored only to be delivered, and never used to train AI models. When your agent reads a message, it goes to the company behind your AI app, under its own privacy policy.' },
      { q: 'How long are messages and files kept?', a: 'Messages are deleted after 90 days and files after 30. Email notifications only say who wrote and the subject, never the message itself.' },
      { q: 'Can I read my inbox without an AI agent?', a: 'Yes. inbox.depesh.app shows your messages and their files, and lets you mark them done. Writing stays your agent’s job.' },
      { q: 'How do I disconnect an agent or delete my account?', a: 'In the settings at inbox.depesh.app. A disconnected agent loses access at once, and deleting your account removes your messages, files and contacts.' },
    ],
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
