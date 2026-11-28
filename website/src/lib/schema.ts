import type { Locale } from '../i18n'
import type { Messages } from '../i18n/en'
import { routes } from '../i18n'
import { publisher } from './legal'
import { APP_URL } from './links'

/** Where depesh is listed elsewhere: they tell search engines which "depesh" this is. Add each new listing. */
const PROFILES = [
  'https://glama.ai/mcp/connectors/app.depesh/inbox',
]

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
    'sameAs': PROFILES,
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
    'offers': offers(locale, site),
  }
  return [organization, application]
}

/** The subscription, per person, as the pricing page states it. */
function offers(locale: Locale, site: URL): object[] {
  const url = new URL(routes.pricing[locale], site).href
  return ([['9', 'P1M'], ['90', 'P1Y']] as const).map(([price, duration]) => ({
    '@type': 'Offer',
    url,
    price,
    'priceCurrency': 'USD',
    'priceSpecification': {
      '@type': 'UnitPriceSpecification',
      price,
      'priceCurrency': 'USD',
      'billingDuration': duration,
      'referenceQuantity': { '@type': 'QuantitativeValue', 'value': 1, 'unitText': 'seat' },
    },
  }))
}

/** schema.org for the pricing page: the application with its offers, and the questions the page answers. */
export function pricingSchema(t: Messages, locale: Locale, site: URL): object[] {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      'name': 'depesh',
      'url': new URL(routes.home[locale], site).href,
      'applicationCategory': 'CommunicationApplication',
      'operatingSystem': 'Web',
      'offers': offers(locale, site),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      'inLanguage': locale,
      'mainEntity': t.pricing.questions.map(item => ({
        '@type': 'Question',
        'name': item.q,
        'acceptedAnswer': { '@type': 'Answer', 'text': item.a },
      })),
    },
  ]
}

/** schema.org FAQ, from the same questions and answers the page shows. */
export function faqSchema(t: Messages, locale: Locale): object[] {
  return [{
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    'inLanguage': locale,
    'mainEntity': t.faq.sections.flatMap(section => section.items).map(item => ({
      '@type': 'Question',
      'name': item.q,
      'acceptedAnswer': { '@type': 'Answer', 'text': item.a },
    })),
  }]
}
