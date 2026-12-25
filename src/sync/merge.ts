import { UNITS } from '../logic/units'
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

const isString = (v: unknown) => typeof v === 'string'
const isBool = (v: unknown) => typeof v === 'boolean'
const isNumber = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const isPositive = (v: unknown) => isNumber(v) && (v as number) > 0
const orNull = (f: (v: unknown) => boolean) => (v: unknown) => v === null || f(v)
const orMissing = (f: (v: unknown) => boolean) => (v: unknown) => v === undefined || orNull(f)(v)
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v)
const oneOf = (...values: string[]) => (v: unknown) => values.includes(v as string)
const isUnit = (v: unknown) => (UNITS as unknown[]).includes(v)

type Shape = Record<string, (v: unknown) => boolean>
const fits = (v: unknown, shape: Shape) =>
  typeof v === 'object' && v !== null && Object.entries(shape).every(([k, f]) => f((v as Record<string, unknown>)[k]))

const META: Shape = { id: isString, updatedAt: isNumber, deviceId: isString, deleted: isBool }
const SHAPES: Record<AppRecord['type'], Shape> = {
  produkt: {
    name: isString, section: isString, unit: oneOf('g', 'ml', 'szt.', 'opak.'), tracking: oneOf('ilosc', 'jest'),
    pack: orNull(isPositive), pieceWeight: orNull(isPositive), glassWeight: orNull(isPositive),
  },
  danie: {
    name: isString, category: isString, servings: isPositive, description: isString,
    ingredients: (v) =>
      Array.isArray(v) && v.every((i) => fits(i, { productId: isString, amount: orNull(isPositive), unit: isUnit, optional: isBool })),
  },
  plan: { date: isDate, dishId: isString, servings: isPositive, cooked: isBool, createdAt: isNumber },
  ruch: { productId: isString, delta: isNumber, reason: oneOf('zakupy', 'ugotowane', 'korekta'), planId: orNull(isString) },
  zakup: {
    name: isString, quantity: isString, section: isString, done: isBool, createdAt: isNumber,
    productId: orMissing(isString), amount: orMissing(isPositive), auto: orMissing(isBool),
  },
  ustawienia: { from: isDate, to: isDate, servings: isPositive, sections: (v) => Array.isArray(v) && v.every(isString) },
}

function isRecord(r: unknown): r is AppRecord {
  if (!fits(r, META)) return false
  const { type } = r as { type: unknown }
  return typeof type === 'string' && Object.hasOwn(SHAPES, type) && fits(r, SHAPES[type as AppRecord['type']])
}

/**
 * Czyta plik z Dysku lub kopię zapasową. Przy uszkodzonym lub obcym pliku rzuca błąd, żeby aplikacja
 * nigdy nie nadpisała czegoś, czego nie rozumie.
 */
export function parse(text: string): AppRecord[] {
  let data: Partial<SharedFile> | null
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Plik jest uszkodzony. Niczego nie zmieniono.')
  }
  if (data?.app !== 'co-na-obiad' || !Array.isArray(data.records)) {
    throw new Error('To nie jest plik aplikacji Co na obiad.')
  }
  if (typeof data.schema !== 'number' || data.schema > SCHEMA) {
    throw new Error('Plik zapisała nowsza wersja aplikacji. Zamknij aplikację i otwórz ją ponownie.')
  }
  if (!data.records.every(isRecord)) {
    throw new Error('Plik zawiera nieprawidłowe dane. Niczego nie zmieniono.')
  }
  return data.records
}
