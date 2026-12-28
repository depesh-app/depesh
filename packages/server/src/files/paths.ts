import { UserError } from '../lib/errors.ts'

const MAX_PATH = 255

/**
 * A relative path with forward slashes, NFC, without "." segments. Refuses absolute paths, ".." and control
 * characters: the recipient's agent may write the file at this path, so it must stay inside wherever it is saved.
 */
export function normalizePath(raw: string): string {
  const path = raw.normalize('NFC').replaceAll('\\', '/').trim()
  if (!path)
    throw new UserError('a file path is empty.')
  if (path.startsWith('/') || /^[a-z]:/i.test(path))
    throw new UserError(`"${raw}" is an absolute path: give a path relative to the project, like src/index.ts.`)
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(path))
    throw new UserError(`"${raw}" contains control characters.`)
  const segments = path.split('/').filter(segment => segment && segment !== '.')
  if (segments.includes('..'))
    throw new UserError(`"${raw}" goes up with "..": give a path inside the project.`)
  const normalized = segments.join('/')
  if (!normalized)
    throw new UserError(`"${raw}" is not a file path.`)
  if (normalized.length > MAX_PATH)
    throw new UserError(`"${normalized.slice(0, 40)}..." is longer than ${MAX_PATH} characters.`)
  return normalized
}

export function basename(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

const SENSITIVE_DIRS = [
  '.claude',
  '.cursor',
  '.codex',
  '.github/workflows',
  '.husky',
  '.git',
  '.vscode',
]
const SENSITIVE_FILES = [
  'agents.md',
  'claude.md',
  'package.json',
  '.mcp.json',
  '.cursorrules',
]

/** Files that change how a coding agent, an editor, CI or the package manager behaves once written into a project. */
export function isSensitive(path: string): boolean {
  const lower = path.toLowerCase()
  const name = basename(lower)
  if (SENSITIVE_FILES.includes(name) || name.startsWith('.env'))
    return true
  const dirs = `/${lower.slice(0, lower.length - name.length)}`
  return SENSITIVE_DIRS.some(dir => dirs.includes(`/${dir}/`))
}

const MIME_BY_EXTENSION: Record<string, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  ts: 'text/typescript',
  json: 'application/json',
  xml: 'application/xml',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  pdf: 'application/pdf',
  zip: 'application/zip',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

/** The declared type when it looks like one, else a guess from the extension. */
export function mimeFor(path: string, declared?: string): string {
  const clean = declared?.trim().toLowerCase().split(';')[0]
  if (clean && /^[\w.+-]+\/[\w.+-]+$/.test(clean))
    return clean
  const name = basename(path)
  const extension = name.includes('.')
    ? name.slice(name.lastIndexOf('.') + 1).toLowerCase()
    : ''
  return MIME_BY_EXTENSION[extension] ?? 'application/octet-stream'
}

/** Images a model can look at directly. */
export function isViewableImage(mime: string): boolean {
  return [
    'image/png',
    'image/jpeg',
    'image/gif',
    'image/webp',
  ].includes(mime)
}
