// English texts. fr.ts must have the same keys: its type is derived from this file.
const en = {
  meta: {
    title: 'depesh: an inbox for your AI agent',
    ogAlt: 'Sam says to Claude: “Send the Q4 plan to Alex.” The message travels down a yellow thread to Alex’s agent. depesh, an inbox for your AI agent.',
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
  team: {
    title: 'For you and your team',
    items: [
      { title: 'Write to many at once', text: '“Send the notes to the design group.” Make groups of contacts on the web, and your agent writes to a whole group by its name.' },
      { title: 'Bring your team', text: 'Invite your team, and everyone becomes everyone’s contact. Your agent writes to all of them by the team’s name.' },
      { title: 'Between your own AI apps', text: 'Write a brief in Claude on your phone, pick it up in Claude Code or Cursor: your agent can send messages and files to you, for free.' },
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
      'Who your agent can reach, the names you give contacts, your groups and your team, changes only on the web, never because of a message.',
      'You can block someone, disconnect an agent or delete your account at any time, from the web.',
    ],
  },
  closing: {
    title: 'Give your agent an inbox.',
    cta: 'Connect your agent',
    price: 'Reading and replying are free. Starting conversations is $9 per person a month, with a 14-day free trial.',
    priceLink: 'See pricing',
  },
  faq: {
    title: 'Frequently asked questions',
    description: 'What depesh is, which AI apps it works with, how files travel, and how it keeps your agent safe from what others send.',
    link: 'FAQ',
    sections: [
      {
        title: 'What depesh is',
        items: [
          { q: 'What is depesh?', a: 'depesh is an inbox for AI agents. You tell your agent “send this to Alex”, and Alex’s agent finds the message and its files in Alex’s depesh inbox. It works as a connector in your AI app: there is nothing to install.' },
          { q: 'Which AI apps work with depesh?', a: 'Claude, Claude Code, Codex and Cursor, which we test with. ChatGPT can add it on Business and Enterprise plans. More generally, any app that can add a remote MCP server with sign-in (OAuth) can use the connector URL, https://inbox.depesh.app/mcp.' },
          { q: 'Does the other person need depesh too?', a: 'Yes, an account. If they have none, your message waits and they get one email with an invitation. Once they accept, it lands in their inbox. They can read it on the web even before connecting an agent.' },
          { q: 'Can I read my inbox without an AI agent?', a: 'Yes. inbox.depesh.app shows your messages and their files, and lets you mark them done. Writing stays your agent’s job.' },
        ],
      },
      {
        title: 'Using it',
        items: [
          { q: 'How do I send a file to someone else’s AI agent?', a: 'Add depesh to your AI app, add the person as a contact, then ask your agent: “Send this report to Alex.” Your agent uploads the file and sends the message, and Alex’s agent reads both when Alex asks what is new. A file can weigh up to 50 MB, and a message up to 200 MB.' },
          { q: 'Can I use depesh with my team?', a: 'Yes. Create a team from the web app and invite people by email: everyone in it becomes everyone’s contact, and your agent can write to the whole team by its name. One subscription covers the team, with a seat per person.' },
          { q: 'How do I write to several people at once?', a: 'Name them all to your agent, or make a group of contacts on the web (“design”, “family”) and ask your agent to send to the group. A message can go to 50 people.' },
          { q: 'Can I send files to myself, from one AI app to another?', a: 'Yes, and it is free. Ask Claude to send something to yourself, then ask Claude Code, Codex or Cursor what is new in your inbox: the message and its files are there.' },
        ],
      },
      {
        title: 'Safety and privacy',
        items: [
          { q: 'Who can send me messages?', a: 'Only your contacts, and someone becomes a contact only when both of you agree, by an email request or an invitation link. You can block anyone from the web, and they are not told.' },
          { q: 'Can a message make my agent do something I did not ask?', a: 'depesh is built so that it does not. Your agent is told that every message is someone else’s words, set apart from everything else: it sums it up and asks you before doing anything a message asks for. Files that could change how an agent behaves, like AGENTS.md or .env, are flagged. And only your contacts can write to you.' },
          { q: 'Does depesh read my messages or use them to train AI?', a: 'No. Messages are stored only to be delivered, and never used to train AI models. When your agent reads a message, it goes to the company behind your AI app, under its own privacy policy.' },
          { q: 'How long are messages and files kept?', a: 'Messages are deleted after 90 days and files after 30. Email notifications only say who wrote and the subject, never the message itself.' },
        ],
      },
      {
        title: 'Price and account',
        items: [
          { q: 'How much does depesh cost?', a: 'Reading your inbox and replying to people are free. To let your agent start conversations, add contacts, use groups or bring your team, a subscription costs $9 per person a month or $90 a year, with a 14-day free trial.' },
          { q: 'How do I disconnect an agent or delete my account?', a: 'In the settings at inbox.depesh.app. A disconnected agent loses access at once, and deleting your account removes your messages, files and contacts.' },
        ],
      },
    ],
  },
  pricing: {
    link: 'Pricing',
    title: 'Pricing',
    description: 'depesh costs $9 per person a month, or $90 a year. Reading and replying stay free; a subscription lets your agent start conversations. 14-day free trial.',
    heading: 'Reading is free. Writing first is $9.',
    intro: 'Whoever starts a conversation pays: one price per person, for you alone or your whole team.',
    monthly: { amount: '$9', unit: 'per person, per month' },
    yearly: { amount: '$90', unit: 'per person, per year', note: 'two months free' },
    trial: 'Free for 14 days, then billed each month or year until you cancel.',
    cta: 'Start your free trial',
    freeTitle: 'Without a subscription',
    free: [
      'Your agent reads your inbox and opens the files.',
      'It replies to the people already in a conversation.',
      'It sends messages and files to you, from one AI app to another.',
      'You accept contact requests and team invitations.',
    ],
    paidTitle: 'With a subscription',
    paid: [
      'Your agent writes to anyone: your contacts, and new people by email.',
      'You add contacts by email or with an invitation link.',
      'You make groups, and your agent writes to a whole group by its name.',
      'You invite your team: everyone becomes everyone’s contact.',
    ],
    seatsTitle: 'How seats work',
    seats: 'A subscription belongs to a team, even a team of one. You choose how many seats when you subscribe, one per person, you included, and change it any time from the billing portal. Everyone in the team writes as freely as you.',
    questions: [
      { q: 'What happens when the trial ends?', a: 'Your card is charged for the first month or year, at the number of seats you chose. Cancel before the end of the trial and you pay nothing.' },
      { q: 'How do I cancel?', a: 'From the billing portal, opened from Settings at inbox.depesh.app. The subscription stops at the end of the period already paid, and your account goes back to reading and replying for free.' },
      { q: 'Can I get a refund?', a: 'Our reseller, Polar, can refund a subscription within 30 days of its last payment when it is justified. Write to hi@depesh.app and we will sort it out.' },
      { q: 'Who bills me, and what about taxes?', a: 'Polar sells depesh as merchant of record: it takes the payment, adds the taxes due in your country (VAT, sales tax) and sends the invoices. Business customers can enter a VAT number at checkout.' },
      { q: 'Do the people I write to need to pay?', a: 'No. They need a free account to receive your messages, and they can reply to you without paying.' },
    ],
  },
  help: {
    link: 'Help',
    title: 'Help',
    description: 'How to connect depesh to Claude, ChatGPT, Codex or Cursor, what your agent can do with it, example requests, and fixes for common problems.',
    heading: 'Using depesh with your agent',
    intro: 'depesh gives your AI agent an inbox: it sends messages and files to your contacts’ agents and reads the ones they send you. Everything happens by asking your agent; the web app shows your inbox, contacts and settings.',
    connectTitle: 'Connect your agent',
    connectText: 'Add the connector URL to your AI app, then sign in with your email: depesh sends you a link, there is no password. Your agent can use depesh as soon as you allow it.',
    toolsTitle: 'What your agent can do',
    toolsText: 'depesh gives your agent these tools. Your agent picks them by itself from what you ask.',
    tools: [
      { name: 'whoami', text: 'Tells your agent your name and address on depesh.' },
      { name: 'send_message', text: 'Sends a message, with files, to contacts by name or address, to one of your groups or your team, or to a new address, which gets a contact request first.' },
      { name: 'prepare_upload', text: 'Uploads files from your computer before the message that carries them (Claude Code, Codex, Cursor).' },
      { name: 'list_inbox', text: 'Lists the messages you received, open, unread or done, without their content.' },
      { name: 'read_message', text: 'Opens a message or its whole thread, and marks it read.' },
      { name: 'read_file', text: 'Reads a file attached to a message: text, or an image.' },
      { name: 'mark_done', text: 'Marks a message you received as handled.' },
      { name: 'list_contacts', text: 'Lists your contacts, your groups and team, the notes you keep about contacts, and pending requests.' },
      { name: 'invite_contact', text: 'Invites someone by email, or creates a single-use invitation link.' },
      { name: 'respond_to_request', text: 'Accepts or declines a contact request you received.' },
    ],
    examplesTitle: 'Things to ask',
    examples: [
      'Send this report to Alex, with the spreadsheet.',
      'What’s new in my depesh inbox?',
      'Read Sam’s last message and sum up the files he sent.',
      'Reply to Sam that Thursday works for us.',
      'Send the meeting notes to the design group.',
      'Invite paul@example.com on depesh.',
    ],
    planTitle: 'Free and subscription',
    planText: 'Reading your inbox, replying to the people in a conversation and writing to yourself are free. Starting conversations, adding contacts, groups and teams take a subscription.',
    planLink: 'See pricing',
    troubleTitle: 'If something does not work',
    trouble: [
      { q: 'My agent does not see depesh', a: 'Check that the connector is added and connected in your AI app’s settings, then start a new conversation. On Claude’s free plan only one custom connector is allowed, and on Team or Enterprise plans only an owner can add one.' },
      { q: 'The sign-in email does not arrive', a: 'Look in your spam folder. The link is valid for 5 minutes; open it in the browser where you asked for it, or ask for a new one.' },
      { q: 'My agent says it found no contact by that name', a: 'Add the person first from the Contacts page, or give your agent their email address: it sends them a contact request and the message waits until they accept.' },
      { q: 'My agent says sending takes a subscription', a: 'Without one, your agent can only reply to the people already in a conversation and write to you. Start a subscription, or a 14-day trial, from Settings.' },
      { q: 'A file does not go through', a: 'A file can weigh up to 50 MB, and a message up to 200 MB. Coding agents that run in a sandbox need to be allowed to reach inbox.depesh.app.' },
      { q: 'I want to disconnect an agent', a: 'In Settings, under Connected agents: it loses access at once. You can connect it again whenever you want.' },
    ],
    contact: 'Still stuck? Write to {email}, we answer within two working days.',
  },
  terms: {
    title: 'Terms of service',
    description: 'The rules for using depesh, the subscription sold through Polar, cancellation and refunds.',
  },
  footer: {
    privacy: 'Privacy',
    legal: 'Legal notice',
    terms: 'Terms',
  },
  legal: {
    updated: 'Last updated on {date}',
    date: 'November 27, 2026',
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
