import { SCHEMA, type AppRecord, type SharedFile } from '../model'

/** Czy `a` jest nowsze od `b`. Wynik jest taki sam na każdym urządzeniu. */
export function isNewer(a: AppRecord, b: AppRecord): boolean {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt
  return a.deviceId > b.deviceId
}

/** Łączy dwa zbiory rekord po rekordzie; przy tym samym rekordzie wygrywa nowszy. */
export function merge(a: AppRecord[], b: AppRecord[]): AppRecord[] {
  const out = new Map(a.map((r) => [r.id, r]))
  for (const r of b) {
    const current = out.get(r.id)
    if (!current || isNewer(r, current)) out.set(r.id, r)
  }
  return [...out.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
}

/** Czy w `source` jest coś, czego `target` nie ma albo ma w starszej wersji. */
export function hasNews(source: AppRecord[], target: AppRecord[]): boolean {
  const known = new Map(target.map((r) => [r.id, r]))
  return source.some((r) => {
    const t = known.get(r.id)
    return !t || isNewer(r, t)
  })
}

export function serialize(records: AppRecord[]): string {
  const file: SharedFile = { app: 'co-na-obiad', schema: SCHEMA, records }
  return JSON.stringify(file)
}

function isRecord(r: unknown): r is AppRecord {
  if (typeof r !== 'object' || r === null) return false
  const x = r as Record<string, unknown>
  return (
    x.type === 'zakup' &&
    typeof x.id === 'string' &&
    typeof x.updatedAt === 'number' &&
    Number.isFinite(x.updatedAt) &&
    typeof x.deviceId === 'string' &&
    typeof x.deleted === 'boolean' &&
    typeof x.name === 'string' &&
    typeof x.quantity === 'string' &&
    typeof x.section === 'string' &&
    typeof x.done === 'boolean' &&
    typeof x.createdAt === 'number'
  )
}

/**
 * Czyta plik z Dysku. Przy uszkodzonym lub obcym pliku rzuca błąd, żeby aplikacja
 * nigdy nie nadpisała czegoś, czego nie rozumie.
 */
export function parse(text: string): AppRecord[] {
  let data: Partial<SharedFile> | null
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Wspólny plik jest uszkodzony. Nic w nim nie zmieniono.')
  }
  if (data?.app !== 'co-na-obiad' || !Array.isArray(data.records)) {
    throw new Error('To nie jest plik aplikacji Co na obiad.')
  }
  if (typeof data.schema !== 'number' || data.schema > SCHEMA) {
    throw new Error('Plik zapisała nowsza wersja aplikacji. Zamknij aplikację i otwórz ją ponownie.')
  }
  if (!data.records.every(isRecord)) {
    throw new Error('Wspólny plik zawiera nieprawidłowe dane. Nic w nim nie zmieniono.')
  }
  return data.records
}
