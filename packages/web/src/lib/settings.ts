import { api, errorOf } from '@/lib/api'
import { setCurrentUser } from '@/lib/auth'

export interface Settings {
  name: string
  email: string
  emailNotifications: boolean
}

export async function fetchSettings(): Promise<Settings> {
  const res = await api.api.settings.$get()
  if (!res.ok)
    throw new Error(await errorOf(res))
  return res.json()
}

export async function saveSettings(changes: Partial<Pick<Settings, 'name' | 'emailNotifications'>>): Promise<Settings> {
  const res = await api.api.settings.$patch({ json: changes })
  if (!res.ok)
    throw new Error(await errorOf(res))
  const settings = await res.json()
  setCurrentUser({ name: settings.name, email: settings.email })
  return settings
}
