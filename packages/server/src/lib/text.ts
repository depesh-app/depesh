// Postgres text cannot hold NUL; control and bidi characters in a one-line field only serve to mislead.
export function cleanLine(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim()
}

/** Lowercase, without accents or extra spaces: "  Bób  Léger" and "bob leger" compare equal. */
export function normalizeName(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Display names are chosen by their owner: one line, no angle brackets, no control or bidi characters. */
export function cleanName(value: string): string {
  return cleanLine(value.replace(/[<>]+/g, ' ')).slice(0, 80)
}

// File extensions that are no top-level domain, so "package.json" stays readable. Extensions that are also TLDs
// (.md, .zip, .sh, .py, .mov, .app...) stay defanged: mail clients can link them.
const FILE_EXTENSIONS = new Set([
  'json',
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'vue',
  'yml',
  'yaml',
  'toml',
  'lock',
  'txt',
  'csv',
  'log',
  'env',
  'ini',
  'cfg',
  'conf',
  'sql',
  'xml',
  'html',
  'css',
  'scss',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'svg',
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'tar',
  'tgz',
  'gz',
])

/**
 * Breaks anything a mail client would turn into a link ("evil.com" becomes "evil[.]com"), for text chosen by
 * a sender and mailed from depesh's domain, where it would borrow depesh's credibility.
 */
export function defang(value: string): string {
  return value
    .replace(/(?<=[\w-])\.(?=([a-z]{2,})\b)/gi, (dot, next: string) => FILE_EXTENSIONS.has(next.toLowerCase())
      ? dot
      : '[.]')
    .replaceAll('://', '[:]//')
}

/**
 * "Name <email>", or the email alone when the name is empty. With the name the user gave this contact:
 * "Paul compta (Paul Martin <paul@...>)": the user's own name first, the contact's own and the verified address after.
 */
export function person(value: { name: string, email: string, alias?: string | null }): string {
  const name = cleanName(value.name)
  const own = name
    ? `${name} <${value.email}>`
    : value.email
  return value.alias
    ? `${value.alias} (${own})`
    : own
}

export function formatDate(value: Date): string {
  return `${value.toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

export function formatDay(value: Date): string {
  return value.toISOString().slice(0, 10)
}
