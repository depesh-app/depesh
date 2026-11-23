import { api, json } from '@/lib/api'

export async function fetchAdminOverview() {
  return json(await api.api.admin.overview.$get())
}

export async function fetchAdminAccounts() {
  return (await json(await api.api.admin.accounts.$get())).accounts
}
