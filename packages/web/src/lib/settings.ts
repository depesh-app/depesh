import type { Locale } from '@/i18n'
import { currentLocale, isLocale, setLocale } from '@/i18n'
import { api, errorOf } from '@/lib/api'
import { setCurrentUser } from '@/lib/auth'

export interface Settings {
  name: string
  email: string
  emailNotifications: boolean
  locale: Locale | null
}

export async function fetchSettings(): Promise<Settings> {
  const res = await api.api.settings.$get()
  if (!res.ok)
    throw new Error(await errorOf(res))
  return res.json()
}

export async function saveSettings(changes: Partial<Pick<Settings, 'name' | 'emailNotifications'>> & { locale?: Locale }): Promise<Settings> {
  const res = await api.api.settings.$patch({ json: changes })
  if (!res.ok)
    throw new Error(await errorOf(res))
  const settings = await res.json()
  setCurrentUser({ name: settings.name, email: settings.email })
  return settings
}

let synced = false

/**
 * Once per session after sign-in: a language saved on the account wins (it was chosen), otherwise the one shown now
 * is saved, so that mails come in the language the person reads the site in.
 */
export async function syncLocale(): Promise<void> {
  if (synced)
    return
  synced = true
  try {
    const settings = await fetchSettings()
    if (isLocale(settings.locale))
      setLocale(settings.locale)
    else
      await saveSettings({ locale: currentLocale() })
  }
  catch {
    synced = false
  }
}
