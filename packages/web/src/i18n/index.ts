import { createI18n } from 'vue-i18n'
import en from './en'
import fr from './fr'

export const LOCALES = ['en', 'fr'] as const
export type Locale = (typeof LOCALES)[number]

const STORAGE_KEY = 'depesh.locale'

function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value)
}

// A choice made on this device first, then the browser's languages, then English.
function detect(): Locale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (isLocale(stored))
      return stored
  }
  catch {}
  return navigator.languages.some(language => language.toLowerCase().startsWith('fr')) ? 'fr' : 'en'
}

export const i18n = createI18n({
  legacy: false,
  locale: detect(),
  fallbackLocale: 'en',
  messages: { en, fr },
})

document.documentElement.lang = i18n.global.locale.value

export function currentLocale(): Locale {
  return i18n.global.locale.value as Locale
}

export function setLocale(locale: Locale): void {
  i18n.global.locale.value = locale
  document.documentElement.lang = locale
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  }
  catch {}
}

/** A date as a day in the current language: "Nov 23, 2026" or "23 nov. 2026". */
export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString(currentLocale() === 'fr' ? 'fr-FR' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Long form for sentences: "November 30, 2026" or "30 novembre 2026". */
export function formatLongDay(iso: string): string {
  return new Date(iso).toLocaleDateString(currentLocale() === 'fr' ? 'fr-FR' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' })
}

export { isLocale }

/** The name in examples ("send this to Alex") until a real one is known: the same in both languages, and unisex. */
export const EXAMPLE_NAME = 'Alex'

/** The first word of a name, for "send this to ...", or the example name when there is none yet. */
export function firstName(name: string | undefined): string {
  return name?.trim().split(/\s+/)[0] || EXAMPLE_NAME
}
