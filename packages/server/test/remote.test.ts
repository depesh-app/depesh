import { describe, expect, it } from 'vitest'
import { downloadRemoteFile, isPublicAddress } from '../src/files/remote.ts'

describe('remote file downloads', () => {
  it('only accepts public addresses', () => {
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      '::ffff:127.0.0.1',
      'fd00::1',
      'fe80::1',
      'not an ip',
    ])
      expect(isPublicAddress(address), address).toBe(false)
    for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])
      expect(isPublicAddress(address), address).toBe(true)
  })

  it('refuses plain http, private IP literals and hosts that resolve to private addresses', async () => {
    await expect(downloadRemoteFile('http://example.com/file', 1000)).rejects.toThrow('only https')
    await expect(downloadRemoteFile('https://127.0.0.1/file', 1000)).rejects.toThrow('private address')
    await expect(downloadRemoteFile('https://[::1]/file', 1000)).rejects.toThrow('private address')
    await expect(downloadRemoteFile('https://localhost/file', 1000)).rejects.toThrow('does not resolve to a public address')
    await expect(downloadRemoteFile('not a url', 1000)).rejects.toThrow('not a URL')
  })
})
