import { api, json } from '@/lib/api'

export async function fetchAgents() {
  return json(await api.api.agents.$get())
}

export type ConnectedAgent = Awaited<ReturnType<typeof fetchAgents>>['agents'][number]

export async function revokeAgent(clientId: string) {
  return json(await api.api.agents.revoke.$post({
    json: { clientId },
  }))
}

export async function requestDeletion() {
  return json(await api.api.account['delete-request'].$post())
}

/** The account a deletion link is for; reading it deletes nothing. */
export async function checkDeletionLink(token: string) {
  return json(await api.api.account.delete.$get({
    query: { token },
  }))
}

export async function confirmDeletion(token: string) {
  return json(await api.api.account.delete.$post({
    json: { token },
  }))
}
