import { api, json } from '@/lib/api'

const inbox = api.api.inbox

export type InboxStatus = 'open' | 'unread' | 'done'

export async function fetchOverview() {
  return json(await inbox.overview.$get())
}

export type InboxOverview = Awaited<ReturnType<typeof fetchOverview>>

export async function fetchInbox(status: InboxStatus, before?: string) {
  return json(await inbox.$get({
    query: {
      status,
      ...(before && { before }),
    },
  }))
}

export type InboxPage = Awaited<ReturnType<typeof fetchInbox>>
export type InboxEntry = InboxPage['entries'][number]

export async function fetchThread(id: string) {
  return json(await inbox.messages[':id'].$get({
    param: { id },
  }))
}

export type Thread = Awaited<ReturnType<typeof fetchThread>>
export type ThreadMessage = Thread['messages'][number]

export async function markThreadRead(id: string) {
  return json(await inbox.messages[':id'].read.$post({
    param: { id },
  }))
}

export async function markDone(id: string) {
  return json(await inbox.messages[':id'].done.$post({
    param: { id },
  }))
}

export async function reopen(id: string) {
  return json(await inbox.messages[':id'].reopen.$post({
    param: { id },
  }))
}

/** Redirects to a fresh signed download URL each time, so it never expires while the page is open. */
export function fileUrl(id: string): string {
  return `/api/inbox/files/${encodeURIComponent(id)}`
}

/** The name the user gave first, then the person's own, then their address. */
export function displayName(person: { name: string, email: string, alias?: string | null }): string {
  return person.alias || person.name || person.email
}

/** What follows the display name: the person's own name when an alias hides it, and always the verified address. */
export function identity(person: { name: string, email: string, alias?: string | null }): string {
  if (person.alias) {
    return person.name
      ? `${person.name} <${person.email}>`
      : person.email
  }
  return person.name ? person.email : ''
}
