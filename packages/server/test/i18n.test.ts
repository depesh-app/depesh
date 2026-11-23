import type { Agent } from './helpers.ts'
import { beforeAll, describe, expect, it } from 'vitest'
import { sendNotifications } from '../src/notifications/service.ts'
import { BASE, connectAgent, makeContacts, request } from './helpers.ts'
import { sentMails } from './mail-capture.ts'

let lea: Agent
let max: Agent

function setLocale(agent: Agent, locale: string) {
  return request('/api/settings', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', 'origin': BASE, 'cookie': agent.cookie },
    body: JSON.stringify({ locale }),
  })
}

function lastMailTo(email: string) {
  return sentMails.findLast(mail => mail.to === email)
}

async function askSignInLink(email: string, metadata?: unknown) {
  const res = await request('/api/auth/sign-in/magic-link', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'origin': BASE },
    body: JSON.stringify({ email, callbackURL: '/', metadata }),
  })
  expect(res.status).toBe(200)
  return lastMailTo(email)!
}

beforeAll(async () => {
  lea = await connectAgent('lea@i18n.test', 'Léa')
  max = await connectAgent('max@i18n.test', 'Max')
  expect((await setLocale(lea, 'fr')).status).toBe(200)
})

describe('mail languages', () => {
  it('writes the sign-in mail in the language of the page that asked for it', async () => {
    expect((await askSignInLink('anyone@i18n.test', { locale: 'fr' })).subject).toBe('Votre lien de connexion depesh')
    expect((await askSignInLink('anyone@i18n.test', { locale: 'de' })).subject).toBe('Your depesh sign-in link')
    expect((await askSignInLink('anyone@i18n.test')).subject).toBe('Your depesh sign-in link')
  })

  it('writes a request in the recipient\'s language when known, else in the sender\'s', async () => {
    await lea.call('send_message', { to: ['nouveau@i18n.test'], subject: 'Bonjour', body: 'x' })
    const toStranger = lastMailTo('nouveau@i18n.test')!
    expect(toStranger.subject).toBe('Léa vous a envoyé un message sur depesh')
    expect(toStranger.text).toContain('Léa (lea@i18n.test) veut vous ajouter comme contact sur depesh et vous a envoyé un message : "Bonjour".')
    expect(toStranger.text).toMatch(/La demande expire le \d{1,2} \S+ \d{4}\./)

    await setLocale(max, 'en')
    await lea.call('send_message', { to: [max.email], subject: 'Salut', body: 'x' })
    expect(lastMailTo(max.email)!.subject).toBe('Léa sent you a message on depesh')
  })

  it('writes notifications in the recipient\'s language', async () => {
    await makeContacts(lea, max)
    await max.call('send_message', { to: [lea.email], subject: 'Rapport', body: 'x' })
    await sendNotifications()
    const mail = lastMailTo(lea.email)!
    expect(mail.subject).toBe('Max vous a envoyé un message sur depesh')
    expect(mail.text).toContain('Pour les désactiver : ')
  })

  it('only accepts the supported languages', async () => {
    expect((await setLocale(lea, 'de')).status).toBe(400)
    const settings = await request('/api/settings', { headers: { cookie: lea.cookie } })
    expect(await settings.json()).toMatchObject({ locale: 'fr' })
  })
})
