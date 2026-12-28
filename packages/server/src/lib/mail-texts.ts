// Every mail depesh sends. Names and subjects come in already cleaned and defanged.

/** In UTC like every date the server mails: "December 23, 2026". */
function formatLongDay(date: Date): string {
  return date.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function signInMail(url: string): { subject: string, text: string } {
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

export function requestMail({ who, shortName, url, expiresAt, subject }: RequestMailInput): { subject: string, text: string } {
  const day = formatLongDay(expiresAt)
  return {
    subject: subject
      ? `${shortName} sent you a message on depesh`
      : `${shortName} wants to add you on depesh`,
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

export function notificationMail(input: NotificationMailInput): { subject: string, text: string } {
  const { who, shortName, subjects, count, readUrl, connectUrl, unsubscribeUrl } = input
  const more = count - subjects.length
  const summary = count === 1
    ? `${who} sent you a message on depesh: ${subjects[0]}.`
    : [
        `${who} sent you ${count} messages on depesh:`,
        ...subjects.map(s => `- ${s}`),
        ...(more > 0
          ? [`and ${more} more`]
          : []),
      ].join('\n')
  return {
    subject: count === 1
      ? `${shortName} sent you a message on depesh`
      : `${shortName} sent you ${count} messages on depesh`,
    text: [
      summary,
      '',
      `Read ${count === 1
        ? 'it'
        : 'them'} on depesh: ${readUrl}`,
      'Or ask your AI agent (Claude, ChatGPT, Codex, Cursor...) to check your depesh inbox.',
      `No agent connected yet? Set one up in a minute: ${connectUrl}`,
      '',
      `You get these mails because notifications are on. Turn them off: ${unsubscribeUrl}`,
    ].join('\n'),
  }
}

export function deletionRequestMail(url: string): { subject: string, text: string } {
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

export function accountDeletedMail(): { subject: string, text: string } {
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

export function teamInvitationMail({ who, shortName, team, url, expiresAt }: TeamInvitationMailInput): { subject: string, text: string } {
  const day = formatLongDay(expiresAt)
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
