import type { LookupFunction } from 'node:net'
import { Buffer } from 'node:buffer'
import { lookup as dnsLookup } from 'node:dns'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'

const MAX_REDIRECTS = 3
const TIMEOUT_MS = 60_000

const blocked = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  blocked.addSubnet(network, prefix, 'ipv4')
// IPv4-mapped IPv6 addresses (::ffff:a.b.c.d) are matched against the IPv4 rules by BlockList itself.
for (const [network, prefix] of [
  ['::', 127],
  ['64:ff9b::', 96],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const)
  blocked.addSubnet(network, prefix, 'ipv6')

/** False for loopback, private, link-local, multicast and other addresses no public file host uses. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (!family)
    return false
  return !blocked.check(address, family === 4
    ? 'ipv4'
    : 'ipv6')
}

// Checked at connection time, on the address actually dialed, so a DNS answer cannot change between check and use.
const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err)
      return callback(err, '', 0)
    const usable = addresses.filter(entry => isPublicAddress(entry.address))
    if (!usable.length)
      return callback(new Error(`${hostname} does not resolve to a public address`), '', 0)
    if (options.all)
      return (callback as unknown as (err: null, addresses: typeof usable) => void)(null, usable)
    callback(null, usable[0]!.address, usable[0]!.family)
  })
}

export class RemoteFileError extends Error {}

export interface RemoteFile {
  bytes: Buffer
  contentType: string | undefined
}

function get(url: URL, maxBytes: number, redirects: number): Promise<RemoteFile> {
  if (url.protocol !== 'https:')
    return Promise.reject(new RemoteFileError('only https download URLs are accepted'))
  // Node skips the lookup for an IP literal, so those are checked here.
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host) && !isPublicAddress(host))
    return Promise.reject(new RemoteFileError('the download URL points to a private address'))
  return new Promise((resolvePromise, reject) => {
    const req = request(url, { lookup: publicOnlyLookup, timeout: TIMEOUT_MS }, (res) => {
      const status = res.statusCode ?? 0
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume()
        if (redirects >= MAX_REDIRECTS)
          return reject(new RemoteFileError('too many redirects'))
        return get(new URL(res.headers.location, url), maxBytes, redirects + 1).then(resolvePromise, reject)
      }
      if (status !== 200) {
        res.resume()
        return reject(new RemoteFileError(`the download answered HTTP ${status}`))
      }
      const chunks: Buffer[] = []
      let size = 0
      res.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > maxBytes) {
          req.destroy()
          return reject(new RemoteFileError(`the file is larger than ${maxBytes} bytes`))
        }
        chunks.push(chunk)
      })
      res.on('end', () => resolvePromise({
        bytes: Buffer.concat(chunks),
        contentType: res.headers['content-type'],
      }))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new RemoteFileError('the download timed out')))
    req.on('error', err => reject(err instanceof RemoteFileError
      ? err
      : new RemoteFileError(err.message)))
    req.end()
  })
}

/** Downloads a file a client handed over by URL (ChatGPT's file params): https only, public addresses only, size-capped. */
export function downloadRemoteFile(rawUrl: string, maxBytes: number): Promise<RemoteFile> {
  let url: URL
  try {
    url = new URL(rawUrl)
  }
  catch {
    return Promise.reject(new RemoteFileError('the download URL is not a URL'))
  }
  return get(url, maxBytes, 0)
}
