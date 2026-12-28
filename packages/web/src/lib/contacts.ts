import { api, json } from '@/lib/api'

const contacts = api.api.contacts

export async function fetchContacts() {
  return json(await contacts.$get())
}

export type ContactBook = Awaited<ReturnType<typeof fetchContacts>>

export async function inviteByEmail(email: string) {
  return json(await contacts.invites.$post({
    json: { email },
  }))
}

export async function createLink() {
  return json(await contacts.links.$post())
}

export async function answerRequest(id: string, action: 'accept' | 'decline' | 'block') {
  const request = contacts.requests[':id']
  const param = {
    param: { id },
  }
  if (action === 'accept')
    return json(await request.accept.$post(param))
  if (action === 'decline')
    return json(await request.decline.$post(param))
  return json(await request.block.$post(param))
}

/** Withdraws a request or an invitation link the user sent. */
export async function withdraw(id: string) {
  return json(await contacts.requests[':id'].$delete({
    param: { id },
  }))
}

export async function removeContact(id: string) {
  return json(await contacts.people[':id'].$delete({
    param: { id },
  }))
}

/** The name only the user sees for this contact; null clears it. */
/** What only the user sees about a contact: the name they give them and their note. Null clears either. */
export async function updateContact(id: string, changes: { alias?: string | null, note?: string | null }) {
  return json(await contacts.people[':id'].$patch({
    param: { id },
    json: changes,
  }))
}

export async function block(id: string) {
  return json(await contacts.people[':id'].block.$post({
    param: { id },
  }))
}

export async function createGroup(name: string) {
  return json(await contacts.groups.$post({
    json: { name },
  }))
}

export async function renameGroup(id: string, name: string) {
  return json(await contacts.groups[':id'].$patch({
    param: { id },
    json: { name },
  }))
}

export async function deleteGroup(id: string) {
  return json(await contacts.groups[':id'].$delete({
    param: { id },
  }))
}

/** Replaces the group's members. */
export async function setGroupMembers(id: string, contactIds: string[]) {
  return json(await contacts.groups[':id'].members.$put({
    param: { id },
    json: { contactIds },
  }))
}

/** By address: a block outlives the account it was set on. */
export async function unblock(email: string) {
  return json(await contacts.blocks.$delete({
    json: { email },
  }))
}
