import type { Locale } from './routes'
import en from './en'
import fr from './fr'

export { LOCALES, other, routes } from './routes'
export type { Locale, Page } from './routes'

export function texts(locale: Locale) {
  return locale === 'fr' ? fr : en
}
