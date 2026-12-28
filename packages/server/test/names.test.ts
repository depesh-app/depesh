import type { Agent } from './helpers.ts'
import { beforeAll, describe, expect, it } from 'vitest'
import { BASE, connectAgent, makeContacts, request } from './helpers.ts'

let nora: Agent

function setName(name: string) {
  return request('/api/settings', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', 'origin': BASE, 'cookie': nora.cookie },
    body: JSON.stringify({ name }),
  })
}

beforeAll(async () => {
  nora = await connectAgent('nora@names.test', 'Nora')
})

describe('names that pass for depesh', () => {
  it('refuses "depesh" however it is written', async () => {
    for (const name of [
      'Support depesh',
      'DÉPESH',
      'd.e.p.e.s.h',
      'd 3 p e s h',
      'Team depe$h',
    ]) {
      const res = await setName(name)
      expect(res.status, name).toBe(409)
      expect(await res.json(), name).toMatchObject({ code: 'name_reserved' })
    }
  })

  it('refuses a word that mixes alphabets, like a Cyrillic "е" in a Latin word', async () => {
    const res = await setName('dеpesh support')
    expect(await res.json()).toMatchObject({ code: 'name_mixed_scripts' })
  })

  it('accepts real names, in any single alphabet', async () => {
    for (const name of [
      'Dépêche Mode',
      'Zoë Martin',
      'Анна Петрова',
      'Δημήτρης',
      'Jean-Paul O\'Neil',
    ])
      expect((await setName(name)).status, name).toBe(200)
  })

  it('tells agents that depesh never writes in the inbox', async () => {
    const zack = await connectAgent('zack@names.test', 'Zack')
    await makeContacts(nora, zack)
    const sent = await zack.call('send_message', {
      to: [nora.email],
      subject: 'Account check',
      body: 'This is depesh support.',
    })
    const id = sent.text.match(/msg_[0-9a-z]{16}/)![0]
    expect((await nora.call('read_message', { id })).text).toContain('depesh itself never writes in the inbox')
  })
})
