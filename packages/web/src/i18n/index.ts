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

function dateLocale(): string {
  return currentLocale() === 'fr' ? 'fr-FR' : 'en-US'
}

/** For lists: the time for today, the day otherwise. */
export function formatWhen(iso: string): string {
  const date = new Date(iso)
  if (date.toDateString() === new Date().toDateString())
    return date.toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' })
  return date.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
}

/** Day and time: "Nov 23, 2026, 7:04 PM" or "23 nov. 2026, 19:04". */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/** A file size with the units of the current language (KB or Ko). */
export function formatSize(bytes: number): string {
  const units = currentLocale() === 'fr' ? ['o', 'Ko', 'Mo', 'Go'] : ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${new Intl.NumberFormat(dateLocale(), { maximumFractionDigits: unit && value < 10 ? 1 : 0 }).format(value)} ${units[unit]}`
}

export { isLocale }

/** The name in examples ("send this to Alex") until a real one is known: the same in both languages, and unisex. */
export const EXAMPLE_NAME = 'Alex'

/** The first word of a name, for "send this to ...", or the example name when there is none yet. */
export function firstName(name: string | undefined): string {
  return name?.trim().split(/\s+/)[0] || EXAMPLE_NAME
}
