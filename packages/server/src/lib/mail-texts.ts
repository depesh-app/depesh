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

export function deletionRequestMail(locale: Locale, url: string): { subject: string, text: string } {
  if (locale === 'fr') {
    return {
      subject: 'Confirmez la suppression de votre compte depesh',
      text: [
        'Pour supprimer définitivement votre compte depesh, ouvrez ce lien et confirmez :',
        '',
        url,
        '',
        'Le lien expire dans 15 minutes. Si vous ne l\'avez pas demandé, ignorez ce mail : votre compte reste tel quel.',
      ].join('\n'),
    }
  }
  return {
    subject: 'Confirm the deletion of your depesh account',
    text: [
      'To delete your depesh account for good, open this link and confirm:',
      '',
      url,
      '',
      'The link expires in 15 minutes. If you did not ask for it, ignore this mail: your account stays as it is.',
    ].join('\n'),
  }
}

export function accountDeletedMail(locale: Locale): { subject: string, text: string } {
  if (locale === 'fr') {
    return {
      subject: 'Votre compte depesh est supprimé',
      text: 'Votre compte depesh a été supprimé, avec vos messages, vos fichiers, vos contacts et les agents connectés. Vous pouvez en recréer un quand vous voulez.',
    }
  }
  return {
    subject: 'Your depesh account is deleted',
    text: 'Your depesh account was deleted, along with your messages, files, contacts and connected agents. You can create a new one any time.',
  }
}

interface TeamInvitationMailInput {
  /** "Name (email)", or the email alone. */
  who: string
  shortName: string
  team: string
  url: string
  expiresAt: Date
}

export function teamInvitationMail(locale: Locale, { who, shortName, team, url, expiresAt }: TeamInvitationMailInput): { subject: string, text: string } {
  const day = formatLongDay(expiresAt, locale)
  if (locale === 'fr') {
    return {
      subject: `${shortName} vous invite dans l'équipe "${team}" sur depesh`,
      text: [
        `${who} vous invite à rejoindre l'équipe "${team}" sur depesh.`,
        '',
        'depesh est une boîte de réception que votre agent IA (Claude, ChatGPT, Codex, Cursor...) peut lire : on peut lui envoyer des consignes et des fichiers. Dans une équipe, chacun devient le contact des autres.',
        'Acceptez ou refusez :',
        url,
        '',
        `Si vous ne connaissez pas cette personne, ignorez ce mail. L'invitation expire le ${day}.`,
      ].join('\n'),
    }
  }
  return {
    subject: `${shortName} invited you to the "${team}" team on depesh`,
    text: [
      `${who} invited you to join the "${team}" team on depesh.`,
      '',
      'depesh is an inbox your AI agent (Claude, ChatGPT, Codex, Cursor...) can read, so people can send it briefs and files. In a team, everyone becomes everyone else\'s contact.',
      'Accept or decline:',
      url,
      '',
      `If you do not know this person, ignore this mail. The invitation expires on ${day}.`,
    ].join('\n'),
  }
}
