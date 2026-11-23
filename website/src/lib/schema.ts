import type { Locale } from '../i18n'
import type { Messages } from '../i18n/en'
import { routes } from '../i18n'
import { publisher } from './legal'
import { APP_URL } from './links'

/** schema.org description of depesh, for the home pages. */
export function homeSchema(t: Messages, locale: Locale, site: URL): object[] {
  const organization = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    'name': 'depesh',
    'url': site.href,
    'logo': new URL('/icon-512.png', site).href,
    'email': publisher.email,
    'founder': { '@type': 'Person', 'name': publisher.name },
  }
  const application = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    'name': 'depesh',
    'url': new URL(routes.home[locale], site).href,
    'description': t.meta.description,
    'applicationCategory': 'CommunicationApplication',
    'operatingSystem': 'Web',
    'inLanguage': locale,
    'installUrl': APP_URL,
    'publisher': { '@type': 'Organization', 'name': 'depesh', 'url': site.href },
  }
  return [organization, application]
}

/** schema.org FAQ, from the same questions and answers the page shows. */
export function faqSchema(t: Messages, locale: Locale): object[] {
  return [{
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    'inLanguage': locale,
    'mainEntity': t.faq.items.map(item => ({
      '@type': 'Question',
      'name': item.q,
      'acceptedAnswer': { '@type': 'Answer', 'text': item.a },
    })),
  }]
}
