// Postgres text cannot hold NUL; control and bidi characters in a one-line field only serve to mislead.
export function cleanLine(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim()
}

/** Display names are chosen by their owner: one line, no angle brackets, no control or bidi characters. */
export function cleanName(value: string): string {
  return cleanLine(value.replace(/[<>]+/g, ' ')).slice(0, 80)
}

/** "Name <email>", or the email alone when the name is empty. */
export function person(value: { name: string, email: string }): string {
  const name = cleanName(value.name)
  return name ? `${name} <${value.email}>` : value.email
}

export function formatDate(value: Date): string {
  return `${value.toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

export function formatDay(value: Date): string {
  return value.toISOString().slice(0, 10)
}
