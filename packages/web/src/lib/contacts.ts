import { api, errorOf } from '@/lib/api'

type Success<R> = Extract<R, { ok: true }> extends { json: () => Promise<infer T> } ? T : never

/** The typed body of a successful answer; the API's error message otherwise. */
async function json<R extends Response>(res: R): Promise<Success<R>> {
  if (!res.ok)
    throw new Error(await errorOf(res))
  return res.json() as Promise<Success<R>>
}

const contacts = api.api.contacts

export async function fetchContacts() {
  return json(await contacts.$get())
}

export type ContactBook = Awaited<ReturnType<typeof fetchContacts>>

export async function inviteByEmail(email: string) {
  return json(await contacts.invites.$post({ json: { email } }))
}

export async function createLink() {
  return json(await contacts.links.$post())
}

export async function answerRequest(id: string, action: 'accept' | 'decline' | 'block') {
  const request = contacts.requests[':id']
  const param = { param: { id } }
  if (action === 'accept')
    return json(await request.accept.$post(param))
  if (action === 'decline')
    return json(await request.decline.$post(param))
  return json(await request.block.$post(param))
}

/** Withdraws a request or an invitation link the user sent. */
export async function withdraw(id: string) {
  return json(await contacts.requests[':id'].$delete({ param: { id } }))
}

export async function removeContact(id: string) {
  return json(await contacts.people[':id'].$delete({ param: { id } }))
}

/** The name only the user sees for this contact; null clears it. */
export async function renameContact(id: string, alias: string | null) {
  return json(await contacts.people[':id'].$patch({ param: { id }, json: { alias } }))
}

export async function block(id: string) {
  return json(await contacts.people[':id'].block.$post({ param: { id } }))
}

export async function unblock(id: string) {
  return json(await contacts.people[':id'].block.$delete({ param: { id } }))
}
