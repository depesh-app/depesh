import pino from 'pino'

// Database errors carry users' content: Drizzle puts a failed query's parameters in its message (and so its stack),
// and Postgres quotes the offending value ('invalid input syntax for type integer: "..."') or the whole row
// ("Failing row contains (...)"). Message bodies, subjects and file names must never reach the logs or Sonar.

interface PgError extends Error {
  code: string
  severity: string
  constraint?: string
  table?: string
  column?: string
}

interface QueryError extends Error {
  query: string
  params: unknown[]
}

function isPgError(err: unknown): err is PgError {
  return err instanceof Error && typeof (err as PgError).code === 'string' && typeof (err as PgError).severity === 'string'
}

function isQueryError(err: unknown): err is QueryError {
  return err instanceof Error && typeof (err as QueryError).query === 'string' && Array.isArray((err as QueryError).params)
}

export function isDatabaseError(err: unknown): boolean {
  return isQueryError(err) || isPgError(err)
}

function frames(stack: string | undefined): string {
  return (stack ?? '').split('\n').filter(line => line.startsWith('    at ')).join('\n')
}

/**
 * The error as it may be logged or reported. A database error becomes a new one keeping only the query text (with
 * its $n placeholders), the Postgres code, the constraint, table and column names, and the stack frames.
 */
export function sanitizeError(err: unknown): unknown {
  if (!isDatabaseError(err))
    return err
  const original = err as Error
  const pg = isQueryError(original)
    ? original.cause
    : original
  const details = isPgError(pg)
    ? [
        `postgres ${pg.code}`,
        pg.constraint && `constraint ${pg.constraint}`,
        pg.table && `table ${pg.table}`,
        pg.column && `column ${pg.column}`,
      ].filter(Boolean).join(', ')
    : ''
  const head = isQueryError(original)
    ? `Failed query: ${original.query}`
    : 'Database error'
  const safe = new Error(details
    ? `${head} (${details})`
    : head)
  safe.name = isQueryError(original)
    ? 'DrizzleQueryError'
    : 'DatabaseError'
  safe.stack = `${safe.name}: ${safe.message}\n${frames(original.stack)}`
  return safe
}

/** pino's error serializer, applied to the sanitized error. */
export function serializeError(err: unknown): unknown {
  return pino.stdSerializers.err(sanitizeError(err) as Error)
}
