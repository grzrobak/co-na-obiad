import type { Draft, Product, ShoppingItem, Unit } from '../model'
import { round, type Data } from './data'
import { formatAmount, formatPurchase, toBase } from './units'

const EPS = 1e-6

export interface Need {
  product: Product
  /** Suma w jednostce bazowej. */
  required: number
  /** Ilości, których nie da się przeliczyć na jednostkę produktu. */
  other: Map<Unit, number>
  optional: boolean
  dishes: Set<string>
}

/** Zapotrzebowanie nieugotowanych dań od dziś do końca okresu. */
export function computeNeeds(d: Data): Need[] {
  const needs = new Map<string, Need>()
  for (const entry of d.plan) {
    const dish = d.dishById.get(entry.dishId)
    if (entry.cooked || entry.date < d.today || entry.date > d.settings.to || !dish || dish.deleted) continue
    const factor = entry.servings / dish.servings
    for (const ing of dish.ingredients) {
      const product = d.productById.get(ing.productId)
      if (!product) continue
      let need = needs.get(product.id)
      if (!need) needs.set(product.id, (need = { product, required: 0, other: new Map(), optional: true, dishes: new Set() }))
      need.dishes.add(dish.name)
      if (!ing.optional) need.optional = false
      if (product.tracking === 'jest' || ing.amount === null) continue
      const amount = ing.amount * factor
      const base = toBase(product, amount, ing.unit)
      if (base === null) need.other.set(ing.unit, (need.other.get(ing.unit) ?? 0) + amount)
      else need.required += base
    }
  }
  return [...needs.values()]
}

/** Zaokrągla w górę do pełnych opakowań, sztuk lub całych gramów. */
export function roundUp(p: Product, amount: number): number {
  const step = p.pack || 1
  return Math.ceil(amount / step - EPS) * step
}

export interface ToBuy {
  product: Product
  /** null, gdy ilości nie da się policzyć (przyprawy, brak przelicznika). */
  amount: number | null
  label: string
  optional: boolean
  dishes: string[]
}

export interface ShoppingList {
  toBuy: ToBuy[]
  /** Potrzebne do planu, ale według zapasów są już w domu. */
  atHome: Need[]
}

export function computeList(d: Data): ShoppingList {
  const cart = new Map<string, number>()
  for (const i of d.items) if (i.auto && i.done && i.productId) cart.set(i.productId, (cart.get(i.productId) ?? 0) + (i.amount ?? 0))

  const out: ShoppingList = { toBuy: [], atHome: [] }
  for (const need of computeNeeds(d)) {
    const { product: p } = need
    const row = { product: p, optional: need.optional, dishes: [...need.dishes] }
    const stock = Math.max(0, d.stock.get(p.id) ?? 0)
    const inCart = cart.has(p.id)

    if (p.tracking === 'jest' || (need.required < EPS && need.other.size === 0)) {
      if (stock > 0) out.atHome.push(need)
      else if (!inCart) out.toBuy.push({ ...row, amount: null, label: '' })
      continue
    }
    const missing = need.required - stock - (cart.get(p.id) ?? 0)
    const other = inCart ? [] : [...need.other].map(([u, n]) => formatAmount(n, u))
    const amount = missing > EPS ? round(roundUp(p, missing)) : null
    if (amount !== null || other.length) {
      const label = [...(amount !== null ? [formatPurchase(p, amount)] : []), ...other].join(' + ')
      out.toBuy.push({ ...row, amount, label })
    } else if (!inCart) out.atHome.push(need)
  }
  out.toBuy.sort((a, b) => a.product.name.localeCompare(b.product.name, 'pl'))
  out.atHome.sort((a, b) => a.product.name.localeCompare(b.product.name, 'pl'))
  return out
}

const move = (productId: string, delta: number, reason: 'zakupy' | 'korekta'): Draft => ({
  id: crypto.randomUUID(),
  type: 'ruch',
  productId,
  delta: round(delta),
  reason,
  planId: null,
})

/** Ustawia stan zapasu na podaną ilość (dla „jest / nie ma”: 1 lub 0). */
export function setStock(d: Data, productId: string, target: number): Draft[] {
  const delta = round(target - (d.stock.get(productId) ?? 0))
  return delta ? [move(productId, delta, 'korekta')] : []
}

/** Odhaczone produkty przechodzą do zapasów i znikają z listy. */
export function finishShopping(d: Data): { drafts: Draft[]; stocked: number } {
  const bought = d.items.filter((i) => i.done)
  const moves: Draft[] = []
  const staples = new Set<string>()
  for (const i of bought) {
    const p = i.productId ? d.productById.get(i.productId) : undefined
    if (!p || p.deleted) continue
    if (p.tracking === 'jest') {
      if ((d.stock.get(p.id) ?? 0) <= 0 && !staples.has(p.id)) moves.push(move(p.id, 1 - (d.stock.get(p.id) ?? 0), 'zakupy'))
      staples.add(p.id)
    } else if (i.amount) moves.push(move(p.id, i.amount, 'zakupy'))
  }
  return { drafts: [...moves, ...bought.map((i): Draft => ({ ...i, deleted: true }))], stocked: moves.length }
}

/** Oznacza danie jako ugotowane i zdejmuje składniki, nigdy poniżej zera. */
export function cook(d: Data, planId: string): Draft[] {
  const entry = d.plan.find((e) => e.id === planId)
  const dish = entry && d.dishById.get(entry.dishId)
  if (!entry || !dish) return []
  const used = new Map<string, number>()
  for (const ing of dish.ingredients) {
    const p = d.productById.get(ing.productId)
    if (!p || p.tracking === 'jest' || ing.amount === null) continue
    const base = toBase(p, (ing.amount * entry.servings) / dish.servings, ing.unit)
    if (base) used.set(p.id, (used.get(p.id) ?? 0) + base)
  }
  const drafts: Draft[] = [{ ...entry, cooked: true }]
  for (const [productId, amount] of used) {
    const delta = Math.min(amount, d.stock.get(productId) ?? 0)
    // Stały identyfikator: podwójne „Ugotowane” nie zdejmie składników dwa razy.
    if (delta > EPS)
      drafts.push({ id: `ruch-${planId}-${productId}`, type: 'ruch', productId, delta: -round(delta), reason: 'ugotowane', planId })
  }
  return drafts
}

export function uncook(d: Data, planId: string): Draft[] {
  const entry = d.plan.find((e) => e.id === planId)
  if (!entry) return []
  return [{ ...entry, cooked: false }, ...d.moves.filter((m) => m.planId === planId).map((m): Draft => ({ ...m, deleted: true }))]
}

export function itemLabel(d: Data, i: ShoppingItem): string {
  const p = i.productId ? d.productById.get(i.productId) : undefined
  return p && i.amount ? formatPurchase(p, i.amount) : i.quantity
}
