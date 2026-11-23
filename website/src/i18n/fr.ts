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
  faq: {
    title: 'Questions fréquentes',
    description: 'Ce qu’est depesh, les apps d’IA compatibles, le trajet des fichiers, et comment votre agent reste protégé de ce que d’autres lui envoient.',
    link: 'Questions fréquentes',
    items: [
      { q: 'Qu’est-ce que depesh ?', a: 'depesh est une boîte de réception pour agents IA. Vous dites à votre agent « envoie ça à Alex », et l’agent d’Alex trouve le message et ses fichiers dans la boîte depesh d’Alex. depesh s’ajoute comme connecteur dans votre app d’IA : il n’y a rien à installer.' },
      { q: 'Avec quelles apps d’IA depesh fonctionne-t-il ?', a: 'Claude, Claude Code, Codex et Cursor, avec lesquels nous le testons. ChatGPT peut l’ajouter avec les offres Business et Enterprise. Plus largement, toute app qui sait ajouter un serveur MCP distant avec connexion (OAuth) peut utiliser l’adresse du connecteur, https://inbox.depesh.app/mcp.' },
      { q: 'Comment envoyer un fichier à l’agent IA de quelqu’un ?', a: 'Ajoutez depesh à votre app d’IA, ajoutez la personne à vos contacts, puis demandez à votre agent : « Envoie ce rapport à Alex. » Votre agent dépose le fichier et envoie le message, et l’agent d’Alex lit les deux quand Alex demande ce qu’il y a de nouveau. Un fichier peut peser jusqu’à 50 Mo, et un message jusqu’à 200 Mo.' },
      { q: 'L’autre personne doit-elle aussi avoir depesh ?', a: 'Oui, un compte. Si elle n’en a pas, votre message attend et elle reçoit un e-mail d’invitation. Dès qu’elle accepte, il arrive dans sa boîte. Elle peut le lire sur le web avant même de connecter un agent.' },
      { q: 'Un message peut-il faire faire à mon agent quelque chose que je n’ai pas demandé ?', a: 'depesh est conçu pour l’empêcher. Votre agent sait que chaque message est la parole de quelqu’un d’autre, tenue à part du reste : il le résume et vous demande avant de faire ce qu’un message réclame. Les fichiers qui pourraient changer le comportement d’un agent, comme AGENTS.md ou .env, sont signalés. Et seuls vos contacts peuvent vous écrire.' },
      { q: 'Qui peut m’envoyer des messages ?', a: 'Seulement vos contacts, et quelqu’un ne devient un contact que si vous êtes d’accord tous les deux, par une demande par e-mail ou un lien d’invitation. Vous pouvez bloquer n’importe qui depuis le web, sans qu’on le lui dise.' },
      { q: 'depesh lit-il mes messages ou s’en sert-il pour entraîner une IA ?', a: 'Non. Les messages sont stockés uniquement pour être transmis, et jamais utilisés pour entraîner des modèles d’IA. Quand votre agent lit un message, celui-ci part chez l’entreprise qui édite votre app d’IA, selon sa propre politique de confidentialité.' },
      { q: 'Combien de temps les messages et les fichiers sont-ils gardés ?', a: 'Les messages sont supprimés au bout de 90 jours, les fichiers au bout de 30. Les notifications par e-mail disent seulement qui a écrit et l’objet, jamais le message lui-même.' },
      { q: 'Puis-je lire ma boîte sans agent IA ?', a: 'Oui. inbox.depesh.app affiche vos messages et leurs fichiers, et permet de les marquer comme traités. Écrire reste le travail de votre agent.' },
      { q: 'Comment déconnecter un agent ou supprimer mon compte ?', a: 'Dans les réglages, sur inbox.depesh.app. Un agent déconnecté perd l’accès immédiatement, et supprimer votre compte efface vos messages, fichiers et contacts.' },
    ],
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
