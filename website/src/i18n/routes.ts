export const LOCALES = ['en', 'fr'] as const
export type Locale = (typeof LOCALES)[number]

/** Every page in both languages: the switcher and hreflang links pair them through this table. */
export const routes = {
  home: { en: '/', fr: '/fr' },
  privacy: { en: '/privacy', fr: '/fr/confidentialite' },
  legal: { en: '/legal', fr: '/fr/mentions-legales' },
  faq: { en: '/faq', fr: '/fr/faq' },
  pricing: { en: '/pricing', fr: '/fr/tarifs' },
  terms: { en: '/terms', fr: '/fr/conditions' },
  help: { en: '/help', fr: '/fr/aide' },
} as const

export type Page = keyof typeof routes

export function other(locale: Locale): Locale {
  return locale === 'en' ? 'fr' : 'en'
}
