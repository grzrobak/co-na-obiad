import type { Dish } from '../model'
import type { Data } from './data'
import { addDays } from './dates'

/** Tyle dni przed i po losowanym dniu danie nie powinno się powtórzyć. */
const GAP = 7

/**
 * Losuje danie na podany dzień. Najpierw spośród dań, których nie ma w planie
 * w sąsiednich dniach; gdy takich brak, spośród wszystkich pozostałych.
 * `seen` to propozycje już odrzucone: wracają dopiero, gdy skończą się inne.
 */
export function drawDish(d: Data, date: string, category: string | null, seen: string[], random = Math.random): Dish | null {
  let pool = d.dishes.filter((x) => (category ? x.category === category : x.category !== 'Dodatek'))
  if (!pool.length && !category) pool = d.dishes
  if (!pool.length) return null

  const from = addDays(date, -GAP)
  const to = addDays(date, GAP)
  const nearby = new Set(d.plan.filter((e) => e.date >= from && e.date <= to).map((e) => e.dishId))
  const today = new Set(d.plan.filter((e) => e.date === date).map((e) => e.dishId))
  const last = seen.at(-1)
  const candidates =
    [
      pool.filter((x) => !nearby.has(x.id) && !seen.includes(x.id)),
      pool.filter((x) => !today.has(x.id) && !seen.includes(x.id)),
      pool.filter((x) => !today.has(x.id) && x.id !== last),
      pool.filter((x) => x.id !== last),
    ].find((list) => list.length) ?? pool
  return candidates[Math.floor(random() * candidates.length)]
}
