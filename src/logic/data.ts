import { SECTIONS, SETTINGS_ID, type AppRecord, type Dish, type PlanEntry, type Product, type Settings, type ShoppingItem } from '../model'
import { addDays } from './dates'

export interface Data {
  today: string
  /** Mapy zawierają też usunięte rekordy, żeby historia planu znała nazwy dań. */
  productById: Map<string, Product>
  dishById: Map<string, Dish>
  products: Product[]
  dishes: Dish[]
  plan: PlanEntry[]
  items: ShoppingItem[]
  stock: Map<string, number>
  usage: Set<string>
  moves: Extract<AppRecord, { type: 'ruch' }>[]
  settings: Settings
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'pl')
export const round = (n: number) => Math.round(n * 1000) / 1000

export function buildData(records: AppRecord[], today: string): Data {
  const of = <T extends AppRecord['type']>(type: T) => records.filter((r) => r.type === type) as Extract<AppRecord, { type: T }>[]
  const live = <T extends AppRecord>(list: T[]) => list.filter((r) => !r.deleted)

  const moves = live(of('ruch'))
  const stock = new Map<string, number>()
  for (const m of moves) stock.set(m.productId, round((stock.get(m.productId) ?? 0) + m.delta))

  const dishes = live(of('danie')).sort(byName)
  const usage = new Set([...dishes.flatMap((d) => d.ingredients.map((i) => i.productId)), ...moves.map((m) => m.productId)])

  const saved = of('ustawienia')[0]
  const settings: Settings = {
    ...(saved ?? { id: SETTINGS_ID, type: 'ustawienia', servings: 4, updatedAt: 0, deviceId: '', deleted: false, from: '', to: '' }),
    sections: [...new Set([...(saved?.sections ?? []).filter((s) => SECTIONS.includes(s)), ...SECTIONS])],
  }
  // Miniony okres zastępuje najbliższy tydzień.
  if (settings.to < today) Object.assign(settings, { from: today, to: addDays(today, 6) })

  return {
    today,
    productById: new Map(of('produkt').map((p) => [p.id, p])),
    dishById: new Map(of('danie').map((d) => [d.id, d])),
    products: live(of('produkt')).sort(byName),
    dishes,
    plan: live(of('plan')).sort((a, b) => a.createdAt - b.createdAt),
    items: live(of('zakup')).sort((a, b) => a.createdAt - b.createdAt),
    stock,
    usage,
    moves,
    settings,
  }
}

export const normalize = (s: string) =>
  s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pl').replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '')

export const findProduct = (products: Product[], name: string) => products.find((p) => normalize(p.name) === normalize(name))

/** Podpowiedzi; „cebule” znajdzie też „cebula”, żeby nie powstał drugi produkt. */
export function suggest(products: Product[], text: string): Product[] {
  const q = normalize(text)
  if (q.length < 2) return []
  const stem = q.length > 4 ? q.slice(0, -1) : q
  return products.filter((p) => normalize(p.name).split(' ').some((w) => w.startsWith(stem)) || normalize(p.name).startsWith(stem)).slice(0, 5)
}
