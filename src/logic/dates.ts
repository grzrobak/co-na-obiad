const pad = (n: number) => String(n).padStart(2, '0')
/** Data lokalna, nie UTC: po północy ma być już następny dzień. */
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = () => iso(new Date())

function parse(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(date: string, n: number): string {
  const d = parse(date)
  d.setDate(d.getDate() + n)
  return iso(d)
}

export function daysBetween(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to && out.length < 62; d = addDays(d, 1)) out.push(d)
  return out
}

export function dayName(date: string, now: string): string {
  const text = parse(date).toLocaleDateString('pl', { weekday: 'long', day: 'numeric', month: 'long' })
  if (date === now) return `Dziś, ${text}`
  if (date === addDays(now, 1)) return `Jutro, ${text}`
  return text[0].toLocaleUpperCase('pl') + text.slice(1)
}

export const shortDate = (date: string) => parse(date).toLocaleDateString('pl', { day: 'numeric', month: 'short' })
