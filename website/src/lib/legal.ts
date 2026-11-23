import { CONTACT_EMAIL } from './links'

/** Publisher of depesh.app and inbox.depesh.app (French LCEN, article 6-III). Same as glanou.com. */
export const publisher = {
  name: 'Joris Gallot',
  status: { en: 'sole proprietor (entrepreneur individuel)', fr: 'entrepreneur individuel (EI)' },
  siret: '897 782 983 00034',
  address: '2 rue Saint-Vincent de Paul, 69008 Lyon, France',
  email: CONTACT_EMAIL,
}

/** The reseller of subscriptions (merchant of record): it sells to the buyer, under its own checkout terms. */
export const reseller = {
  name: 'Polar Software, Inc.',
  privacy: 'https://polar.sh/legal/privacy-policy',
}
export const POLAR_BUYER_TERMS = 'https://polar.sh/legal/checkout-buyer-terms'

/** Where the server, its database, the file storage and the websites run. */
export const host = {
  name: 'Hetzner Online GmbH',
  address: 'Industriestr. 25, 91710 Gunzenhausen, Germany',
  addressFr: 'Industriestr. 25, 91710 Gunzenhausen, Allemagne',
}

/**
 * Retention, as the server applies it: messages and files in packages/server/src/messages/retention.ts and
 * src/files/service.ts; logs, error reports and audience in Sonar's settings on the VPS.
 */
export const retention = {
  messagesDays: 90,
  filesDays: 30,
  uploadsHours: 24,
  declineDays: 30,
  renameDays: 30,
  logsDays: 14,
  errorsDays: 90,
  trafficDays: 180,
}
