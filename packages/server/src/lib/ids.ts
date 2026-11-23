import { randomBytes } from 'node:crypto'

// Crockford base32, lowercase: no i, l, o, u, so ids survive being read aloud or retyped by an agent.
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz'

/** A prefixed random id: `msg_` + 16 base32 characters (80 bits). */
export function newId(prefix: 'msg' | 'thr' | 'req' | 'att' | 'grp' | 'team'): string {
  const bytes = randomBytes(10)
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = ((value << 8) | byte) & 0xFFFF
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  return `${prefix}_${out}`
}
