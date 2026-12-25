import type { Dish } from '../model'
import type { Data } from './data'
import { addDays } from './dates'
import { computeNeeds } from './shopping'
import { toBase } from './units'

/** Tyle dni przed i po losowanym dniu danie nie powinno się powtórzyć. */
const GAP = 7

export interface Availability {
  /** Od 0 (nic nie ma) do 1 (są wszystkie liczone składniki). */
  score: number
  missing: string[]
}

/**
 * Ile składników dania jest w domu, bez tych potrzebnych do innych zaplanowanych obiadów.
 * Przyprawy nie podnoszą wyniku, bo sól jest w prawie każdym daniu.
 */
export function availability(d: Data): (dish: Dish) => Availability {
  const reserved = new Map(computeNeeds(d).map((n) => [n.product.id, n.required]))
  return (dish) => {
    const shares: number[] = []
    const missing: string[] = []
    for (const ing of dish.ingredients) {
      const p = d.productById.get(ing.productId)
      if (!p || ing.optional) continue
      const stock = d.stock.get(p.id) ?? 0
      if (p.tracking === 'jest' || ing.amount === null) {
        if (stock <= 0) missing.push(p.name)
        continue
      }
      const need = toBase(p, (ing.amount * d.settings.servings) / dish.servings, ing.unit)
      const share = need ? Math.min(1, Math.max(0, stock - (reserved.get(p.id) ?? 0)) / need) : 0
      shares.push(share)
      if (share < 1 - 1e-6) missing.push(p.name)
    }
    const score = shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : missing.length ? 0 : 1
    return { score, missing }
  }
}

/** Dania o zbliżonym wyniku mają równe szanse, żeby losowanie nadal było losowaniem. */
const SIMILAR = 0.15

/**
 * Losuje danie na podany dzień. Najpierw spośród dań, których nie ma w planie
 * w sąsiednich dniach; gdy takich brak, spośród wszystkich pozostałych.
 * Z `fromStock` pierwszeństwo mają dania, do których jest najwięcej składników.
 * `seen` to propozycje już odrzucone: wracają dopiero, gdy skończą się inne.
 */
export function drawDish(d: Data, date: string, category: string | null, seen: string[], fromStock = false, random = Math.random): Dish | null {
  let pool = d.dishes.filter((x) => (category ? x.category === category : x.category !== 'Dodatek'))
  if (!pool.length && !category) pool = d.dishes
  if (!pool.length) return null

  const from = addDays(date, -GAP)
  const to = addDays(date, GAP)
  const nearby = new Set(d.plan.filter((e) => e.date >= from && e.date <= to).map((e) => e.dishId))
  const today = new Set(d.plan.filter((e) => e.date === date).map((e) => e.dishId))
  const last = seen.at(-1)
  let candidates =
    [
      pool.filter((x) => !nearby.has(x.id) && !seen.includes(x.id)),
      pool.filter((x) => !today.has(x.id) && !seen.includes(x.id)),
      pool.filter((x) => !today.has(x.id) && x.id !== last),
      pool.filter((x) => x.id !== last),
    ].find((list) => list.length) ?? pool
  if (fromStock) {
    const of = availability(d)
    const scored = candidates.map((dish) => ({ dish, score: of(dish).score }))
    const best = Math.max(...scored.map((x) => x.score))
    candidates = scored.filter((x) => x.score >= best - SIMILAR).map((x) => x.dish)
  }
  return candidates[Math.floor(random() * candidates.length)]
}
