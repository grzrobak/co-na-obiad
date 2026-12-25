import type { BaseUnit, Product, Unit } from '../model'

const MASS: Partial<Record<Unit, number>> = { g: 1, dag: 10, kg: 1000 }
const VOLUME: Partial<Record<Unit, number>> = { ml: 1, l: 1000, szklanka: 250, łyżka: 15, łyżeczka: 5 }
export const UNITS: Unit[] = ['szt.', 'opak.', 'g', 'dag', 'kg', 'ml', 'l', 'szklanka', 'łyżka', 'łyżeczka']

type Convertible = Pick<Product, 'unit' | 'pack' | 'pieceWeight' | 'glassWeight'>

/** Zamienia ilość na jednostkę bazową produktu; null, gdy nie wiadomo jak. */
export function toBase(p: Convertible, amount: number, unit: Unit): number | null {
  if (unit === p.unit) return amount
  if (unit === 'opak.') return p.pack && amount * p.pack
  const mass = MASS[unit]
  const volume = VOLUME[unit]
  const perMl = p.glassWeight ? p.glassWeight / 250 : null
  switch (p.unit) {
    case 'g':
      if (mass) return amount * mass
      if (volume) return perMl && amount * volume * perMl
      return p.pieceWeight && amount * p.pieceWeight
    case 'ml':
      if (volume) return amount * volume
      if (mass) return perMl && (amount * mass) / perMl
      return p.pieceWeight && amount * p.pieceWeight
    case 'szt.':
      return mass && p.pieceWeight ? (amount * mass) / p.pieceWeight : null
    case 'opak.': {
      const size = mass ?? volume
      return size && p.pieceWeight ? (amount * size) / p.pieceWeight : null
    }
  }
}

export interface Conversion {
  field: 'pack' | 'pieceWeight' | 'glassWeight'
  question: string
}

/** O co trzeba zapytać, żeby przeliczać tę jednostkę; null, gdy już wiadomo albo się nie da. */
export function conversionFor(p: Convertible, unit: Unit): Conversion | null {
  if (toBase(p, 1, unit) !== null) return null
  if (unit === 'opak.') return { field: 'pack', question: `Ile ${p.unit} jest w 1 opakowaniu?` }
  if (p.unit === 'opak.') {
    if (unit === 'szt.') return null
    return { field: 'pieceWeight', question: `Ile ${MASS[unit] ? 'g' : 'ml'} ma 1 opakowanie?` }
  }
  if (unit === 'szt.') return { field: 'pieceWeight', question: `Ile ${p.unit} ma 1 sztuka?` }
  if (p.unit === 'szt.') return MASS[unit] ? { field: 'pieceWeight', question: 'Ile g waży 1 sztuka?' } : null
  return { field: 'glassWeight', question: 'Ile g waży szklanka (250 ml)?' }
}

export function baseOf(unit: Unit): BaseUnit {
  if (MASS[unit]) return 'g'
  if (VOLUME[unit]) return 'ml'
  return unit === 'opak.' ? 'opak.' : 'szt.'
}

const nf = new Intl.NumberFormat('pl', { maximumFractionDigits: 2, useGrouping: false })
export const formatNumber = (n: number) => nf.format(n)

export function formatAmount(amount: number, unit: Unit): string {
  if (unit === 'g' && amount >= 1000) return `${nf.format(amount / 1000)} kg`
  if (unit === 'ml' && amount >= 1000) return `${nf.format(amount / 1000)} l`
  return `${nf.format(amount)} ${unit}`
}

/** Ilość do kupienia, z liczbą opakowań, jeśli produkt je ma. */
export function formatPurchase(p: Pick<Product, 'unit' | 'pack'>, amount: number): string {
  const packs = p.pack ? amount / p.pack : 0
  if (!p.pack || Math.abs(packs - Math.round(packs)) > 1e-6) return formatAmount(amount, p.unit)
  return `${Math.round(packs)} opak. (${formatAmount(p.pack, p.unit)})`
}

/** Czyta liczbę z przecinkiem lub kropką; null, gdy to nie jest liczba dodatnia ani zero. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.')
  return /^\d+(\.\d+)?$|^\.\d+$/.test(t) ? Number(t) : null
}

/** Czyta wpis typu „500 g”, „2 szt” albo „3”. */
export function parseQuantity(p: Product, text: string): number | null {
  const m = text.trim().toLocaleLowerCase('pl').match(/^([\d.,]+)\s*(\S*)$/)
  const n = m && parseNumber(m[1])
  if (!m || n === null) return null
  const unit = m[2] === '' ? p.unit : UNITS.find((u) => u.replace('.', '') === m[2].replace('.', ''))
  return unit ? toBase(p, n, unit) : null
}

/** Wszystkie jednostki, najwygodniejsza dla produktu pierwsza. */
export function shoppingUnits(p: Product | undefined): Unit[] {
  const all = UNITS.slice(0, 7)
  if (!p) return all
  const first: Unit = p.pack || p.tracking === 'jest' ? 'opak.' : p.unit
  return [first, ...all.filter((u) => u !== first)]
}

/** Rozdziela zapis „500 g” na liczbę i jednostkę; null, gdy to inny tekst. */
export function splitQuantity(text: string): { amount: string; unit: string } | null {
  const m = text.trim().match(/^([\d.,]+)\s*(\S+)$/)
  return m && parseNumber(m[1]) !== null ? { amount: m[1], unit: m[2] } : null
}
