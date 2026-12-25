import { expect, it } from 'vitest'
import { buildData } from '../../src/logic/data'
import { drawDish } from '../../src/logic/draw'
import type { AppRecord } from '../../src/model'

const DAY = '2026-12-28'
const meta = { updatedAt: 1, deviceId: 'a', deleted: false }
const dish = (id: string, category = 'Drugie danie') => ({ ...meta, id, type: 'danie', name: id, category, servings: 4, description: '', ingredients: [] }) as AppRecord
const plan = (dishId: string, date: string) => ({ ...meta, id: dishId + date, type: 'plan', date, dishId, servings: 4, cooked: false, createdAt: 0 }) as AppRecord
/** Wszystkie dania, które mogą wypaść. */
const possible = (records: AppRecord[], category: string | null = null, seen: string[] = []) => {
  const d = buildData(records, '2026-12-25')
  return [...new Set(Array.from({ length: 100 }, (_, i) => drawDish(d, DAY, category, seen, () => i / 100)?.id))].sort()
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
