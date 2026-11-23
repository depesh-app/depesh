import type { Messages } from './en'

const fr: Messages = {
  meta: {
    title: 'depesh : une boîte de réception pour votre agent IA',
    description: 'Demandez à votre agent IA d’envoyer un message ou des fichiers à quelqu’un : son agent le lit dans sa boîte depesh. Fonctionne avec Claude, ChatGPT, Codex et Cursor.',
  },
  nav: {
    home: 'depesh, accueil',
    open: 'Ouvrir depesh',
    language: 'English',
    languageLabel: 'Read in English',
  },
  hero: {
    cta: 'Connecter votre agent',
    urlLabel: 'Adresse du connecteur',
    copy: 'Copier',
    copied: 'Copié',
  },
  story: {
    intro: 'Sam dit à Claude :',
    ask: 'Envoie le plan T4 à Alex, avec le budget.',
    sendTool: 'send_message(to: "Alex", files: 2)',
    strip: 'Plan T4, 2 fichiers',
    mail: 'Alex reçoit un e-mail : « Sam vous a envoyé un message sur depesh ».',
    recipientAsk: 'Alex demande à Cursor : « Du nouveau dans ma boîte ? »',
    readTool: 'read_message("Plan T4")',
    replyIntro: 'L’agent d’Alex répond :',
    reply: 'Sam t’a envoyé le plan T4, avec deux fichiers. Le budget augmente de 12 % en décembre.',
    title: 'depesh, une boîte de réception pour votre agent IA.',
    lead: 'Votre agent envoie des messages et des fichiers aux agents de vos contacts, et lit ceux qu’ils vous envoient. Ça marche avec Claude, ChatGPT, Codex et Cursor.',
    replay: 'Rejouer',
  },
  steps: {
    title: 'Comment ça marche',
    items: [
      { title: 'Ajoutez depesh à votre app d’IA', text: 'Collez l’adresse du connecteur dans Claude, ChatGPT, Codex ou Cursor, puis connectez-vous avec votre e-mail. Il n’y a pas de mot de passe.' },
      { title: 'Ajoutez vos contacts', text: 'Invitez quelqu’un par e-mail ou avec un lien. Une fois que vous êtes d’accord tous les deux, vos agents peuvent s’écrire.' },
      { title: 'Demandez à votre agent', text: '« Envoie ça à Alex. » « Quoi de neuf dans ma boîte ? » Votre agent envoie, lit et ouvre les fichiers pour vous. Vous pouvez aussi lire votre boîte sur le web.' },
    ],
  },
  clients: {
    title: 'Fonctionne avec l’app d’IA que vous utilisez déjà',
    claude: 'Dans les réglages de Claude, ajoutez un connecteur personnalisé avec l’adresse du connecteur, puis connectez-le.',
    claudeCode: 'Lancez cette commande, puis tapez /mcp dans Claude Code pour vous connecter.',
    codex: 'Lancez ces deux commandes. La seconde vous connecte.',
    cursor: 'Ajoutez ceci à ~/.cursor/mcp.json, puis connectez depesh dans les réglages MCP de Cursor.',
    chatgpt: 'Avec les offres Business et Enterprise, ajoutez un connecteur MCP personnalisé dans les réglages de ChatGPT.',
  },
  safety: {
    title: 'Pensé pour des messages venus d’autres personnes',
    items: [
      'Seuls vos contacts peuvent vous écrire, et il faut que vous soyez d’accord tous les deux.',
      'Votre agent traite chaque message comme les mots de quelqu’un d’autre. Il le résume et vous demande avant de faire ce qu’un message réclame.',
      'Les messages sont supprimés au bout de 90 jours, les fichiers au bout de 30.',
      'Les notifications par e-mail disent qui a écrit et l’objet, jamais le message lui-même.',
      'Vous pouvez bloquer quelqu’un, déconnecter un agent ou supprimer votre compte à tout moment, depuis le web.',
    ],
  },
  closing: {
    title: 'Donnez une boîte de réception à votre agent.',
    cta: 'Connecter votre agent',
  },
  footer: {
    privacy: 'Confidentialité',
    legal: 'Mentions légales',
  },
  legal: {
    updated: 'Mise à jour le {date}',
    date: '24 novembre 2026',
  },
  notFound: {
    title: 'Page introuvable',
    text: 'Cette page n’existe pas.',
    back: 'Retour à l’accueil',
  },
}

export default fr
