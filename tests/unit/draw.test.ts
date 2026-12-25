import { expect, it } from 'vitest'
import { buildData } from '../../src/logic/data'
import { availability, drawDish } from '../../src/logic/draw'
import type { AppRecord } from '../../src/model'

const DAY = '2026-12-28'
const meta = { updatedAt: 1, deviceId: 'a', deleted: false }
const dish = (id: string, category = 'Drugie danie') => ({ ...meta, id, type: 'danie', name: id, category, servings: 4, description: '', ingredients: [] }) as AppRecord
const plan = (dishId: string, date: string) => ({ ...meta, id: dishId + date, type: 'plan', date, dishId, servings: 4, cooked: false, createdAt: 0 }) as AppRecord
/** Wszystkie dania, które mogą wypaść. */
const possible = (records: AppRecord[], category: string | null = null, seen: string[] = [], fromStock = false) => {
  const d = buildData(records, '2026-12-25')
  return [...new Set(Array.from({ length: 100 }, (_, i) => drawDish(d, DAY, category, seen, fromStock, () => i / 100)?.id))].sort()
}

it('losuje spośród wszystkich obiadów, bez dodatków', () => {
  expect(possible([dish('a'), dish('b', 'Zupa'), dish('c', 'Dodatek')])).toEqual(['a', 'b'])
  expect(possible([dish('c', 'Dodatek')])).toEqual(['c'])
})
it('ogranicza się do wybranego rodzaju', () => {
  expect(possible([dish('a'), dish('b', 'Zupa')], 'Zupa')).toEqual(['b'])
  expect(possible([dish('a')], 'Zupa')).toEqual([undefined])
})
it('unika dań z planu w ciągu 7 dni, a dalsze dopuszcza', () => {
  expect(possible([dish('a'), dish('b'), dish('c'), plan('a', '2026-12-22'), plan('b', '2027-01-05')])).toEqual(['b', 'c'])
})
it('gdy wszystko jest już w planie, omija tylko dania z tego dnia', () => {
  expect(possible([dish('a'), dish('b'), plan('a', DAY), plan('b', '2026-12-29')])).toEqual(['b'])
})
it('nie wraca do odrzuconych, dopóki są inne, i nie powtarza ostatniego', () => {
  const all = [dish('a'), dish('b'), dish('c')]
  expect(possible(all, null, ['a', 'b'])).toEqual(['c'])
  expect(possible(all, null, ['a', 'b', 'c'])).toEqual(['a', 'b'])
  expect(possible([dish('a')], null, ['a'])).toEqual(['a'])
})
it('nie losuje bez dań', () => expect(possible([])).toEqual([undefined]))

const product = (id: string, tracking = 'ilosc') => ({ ...meta, id, type: 'produkt', name: id, section: 'Inne', unit: 'g', pack: null, tracking, pieceWeight: null, glassWeight: null }) as AppRecord
const stock = (productId: string, delta: number) => ({ ...meta, id: 's' + productId, type: 'ruch', productId, delta, reason: 'korekta', planId: null }) as AppRecord
const using = (id: string, ...list: [string, number | null][]) =>
  ({ ...dish(id), ingredients: list.map(([productId, amount]) => ({ productId, amount, unit: 'g', optional: false })) }) as AppRecord
const kitchen = [
  product('makaron'), product('ryż'), product('mięso'), product('sól', 'jest'),
  using('spaghetti', ['makaron', 400], ['mięso', 500], ['sól', null]),
  using('makaron z solą', ['makaron', 400], ['sól', null]),
  using('risotto', ['ryż', 300], ['sól', null]),
]

it('z przełącznikiem najpierw proponuje dania, do których są składniki, potem kolejne', () => {
  const r = [...kitchen, stock('makaron', 400), stock('sól', 1)]
  expect(possible(r)).toHaveLength(3)
  expect(possible(r, null, [], true)).toEqual(['makaron z solą'])
  expect(possible(r, null, ['makaron z solą'], true)).toEqual(['spaghetti'])
  expect(possible(r, null, ['makaron z solą', 'spaghetti'], true)).toEqual(['risotto'])
})
it('nie liczy składników zarezerwowanych dla innych obiadów', () => {
  const r = [...kitchen, stock('makaron', 400), stock('ryż', 300), stock('sól', 1), plan('makaron z solą', '2026-12-26')]
  expect(possible(r, null, [], true)).toEqual(['risotto'])
})
it('sama sól nie daje pierwszeństwa, a braki są wypisane', () => {
  expect(possible([...kitchen, stock('sól', 1)], null, [], true)).toHaveLength(3)
  const d = buildData([...kitchen, stock('makaron', 200)], '2026-12-25')
  const spaghetti = d.dishById.get('spaghetti')!
  expect(availability(d)(spaghetti)).toEqual({ score: 0.25, missing: ['makaron', 'mięso', 'sól'] })
})
