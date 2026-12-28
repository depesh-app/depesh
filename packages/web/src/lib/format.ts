/** A date as a day: "Nov 23, 2026". */
export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Long form for sentences: "November 30, 2026". */
export function formatLongDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** For lists: the time for today, the day otherwise. */
export function formatWhen(iso: string): string {
  const date = new Date(iso)
  if (date.toDateString() === new Date().toDateString())
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  return date.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === new Date().getFullYear()
      ? {}
      : { year: 'numeric' }),
  })
}

/** Day and time: "Nov 23, 2026, 7:04 PM". */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${new Intl.NumberFormat('en-US', {
    maximumFractionDigits: unit && value < 10
      ? 1
      : 0,
  }).format(value)} ${units[unit]}`
}

/** The name in examples ("send this to Alex") until a real one is known: unisex. */
export const EXAMPLE_NAME = 'Alex'

/** The first word of a name, for "send this to ...", or the example name when there is none yet. */
export function firstName(name: string | undefined): string {
  return name?.trim().split(/\s+/)[0] || EXAMPLE_NAME
}
