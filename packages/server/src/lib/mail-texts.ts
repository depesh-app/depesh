import type { Locale } from './locale.ts'
import { formatLongDay } from './locale.ts'

// Every mail depesh sends, in each language. Names and subjects come in already cleaned and defanged.

export function signInMail(locale: Locale, url: string): { subject: string, text: string } {
  if (locale === 'fr') {
    return {
      subject: 'Votre lien de connexion depesh',
      text: `Connectez-vous à depesh :\n\n${url}\n\nLe lien expire dans 5 minutes. Si vous ne l'avez pas demandé, ignorez ce mail.`,
    }
  }
  return {
    subject: 'Your depesh sign-in link',
    text: `Sign in to depesh:\n\n${url}\n\nThe link expires in 5 minutes. If you did not ask for it, ignore this mail.`,
  }
}

interface RequestMailInput {
  /** "Name (email)", or the email alone. */
  who: string
  /** The name alone when there is one, for the subject line. */
  shortName: string
  url: string
  expiresAt: Date
  /** The subject of the message waiting on the request, if any. */
  subject?: string
}

export function requestMail(locale: Locale, { who, shortName, url, expiresAt, subject }: RequestMailInput): { subject: string, text: string } {
  const day = formatLongDay(expiresAt, locale)
  if (locale === 'fr') {
    return {
      subject: subject ? `${shortName} vous a envoyé un message sur depesh` : `${shortName} veut vous ajouter sur depesh`,
      text: [
        subject
          ? `${who} veut vous ajouter comme contact sur depesh et vous a envoyé un message : "${subject}".`
          : `${who} veut vous ajouter comme contact sur depesh.`,
        '',
        'depesh est une boîte de réception que votre agent IA (Claude, ChatGPT, Codex, Cursor...) peut lire : on peut lui envoyer des consignes et des fichiers.',
        subject ? 'Acceptez pour recevoir le message, ou refusez :' : 'Acceptez ou refusez :',
        url,
        '',
        `Si vous ne connaissez pas cette personne, refusez ou ignorez ce mail. La demande expire le ${day}.`,
      ].join('\n'),
    }
  }
  return {
    subject: subject ? `${shortName} sent you a message on depesh` : `${shortName} wants to add you on depesh`,
    text: [
      subject
        ? `${who} wants to add you as a contact on depesh and sent you a message: "${subject}".`
        : `${who} wants to add you as a contact on depesh.`,
      '',
      'depesh is an inbox your AI agent (Claude, ChatGPT, Codex, Cursor...) can read, so people can send it briefs and files.',
      `Accept${subject ? ' to receive the message' : ''}, or decline:`,
      url,
      '',
      `If you do not know this person, decline or ignore this mail. The request expires on ${day}.`,
    ].join('\n'),
  }
}

interface NotificationMailInput {
  who: string
  shortName: string
  /** Quoted subjects, at most the ones listed. */
  subjects: string[]
  /** How many messages arrived in all. */
  count: number
  /** The message itself when there is one, the inbox otherwise. */
  readUrl: string
  connectUrl: string
  unsubscribeUrl: string
}

export function notificationMail(locale: Locale, input: NotificationMailInput): { subject: string, text: string } {
  const { who, shortName, subjects, count, readUrl, connectUrl, unsubscribeUrl } = input
  const more = count - subjects.length
  if (locale === 'fr') {
    const summary = count === 1
      ? `${who} vous a envoyé un message sur depesh : ${subjects[0]}.`
      : [`${who} vous a envoyé ${count} messages sur depesh :`, ...subjects.map(s => `- ${s}`), ...(more > 0 ? [`et ${more} autres`] : [])].join('\n')
    return {
      subject: count === 1 ? `${shortName} vous a envoyé un message sur depesh` : `${shortName} vous a envoyé ${count} messages sur depesh`,
      text: [
        summary,
        '',
        `${count === 1 ? 'Lisez-le' : 'Lisez-les'} sur depesh : ${readUrl}`,
        'Ou demandez à votre agent IA (Claude, ChatGPT, Codex, Cursor...) de consulter votre boîte depesh.',
        `Pas encore d'agent connecté ? C'est fait en une minute : ${connectUrl}`,
        '',
        `Vous recevez ces mails parce que les notifications sont activées. Pour les désactiver : ${unsubscribeUrl}`,
      ].join('\n'),
    }
  }
  const summary = count === 1
    ? `${who} sent you a message on depesh: ${subjects[0]}.`
    : [`${who} sent you ${count} messages on depesh:`, ...subjects.map(s => `- ${s}`), ...(more > 0 ? [`and ${more} more`] : [])].join('\n')
  return {
    subject: count === 1 ? `${shortName} sent you a message on depesh` : `${shortName} sent you ${count} messages on depesh`,
    text: [
      summary,
      '',
      `Read ${count === 1 ? 'it' : 'them'} on depesh: ${readUrl}`,
      'Or ask your AI agent (Claude, ChatGPT, Codex, Cursor...) to check your depesh inbox.',
      `No agent connected yet? Set one up in a minute: ${connectUrl}`,
      '',
      `You get these mails because notifications are on. Turn them off: ${unsubscribeUrl}`,
    ].join('\n'),
  }
}
