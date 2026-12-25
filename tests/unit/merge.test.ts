import { describe, expect, it } from 'vitest'
import { hasNews, merge, parse, serialize } from '../../src/sync/merge'
import { guessSection, type ShoppingItem } from '../../src/model'

const item = (id: string, updatedAt: number, patch: Partial<ShoppingItem> = {}): ShoppingItem => ({
  id, type: 'zakup', name: id, quantity: '', section: 'Inne', done: false, createdAt: 0, updatedAt, deviceId: 'a', deleted: false, ...patch,
})

describe('łączenie zmian', () => {
  it('zachowuje rekordy dodane na obu telefonach', () => {
    expect(merge([item('makaron', 1)], [item('cebula', 1)]).map((r) => r.id)).toEqual(['cebula', 'makaron'])
  })
  it('wybiera nowszą wersję tego samego rekordu', () => {
    const [r] = merge([item('x', 1)], [item('x', 2, { done: true })])
    expect(r).toMatchObject({ done: true })
  })
  it('daje ten sam wynik niezależnie od kolejności, także przy remisie', () => {
    const a = [item('x', 5, { deviceId: 'a', quantity: '1' }), item('y', 1)]
    const b = [item('x', 5, { deviceId: 'b', quantity: '2' }), item('z', 1)]
    expect(merge(a, b)).toEqual(merge(b, a))
    expect(merge(merge(a, b), b)).toEqual(merge(a, b))
  })
  it('nie przywraca usuniętego rekordu ze starszej kopii', () => {
    expect(merge([item('x', 2, { deleted: true })], [item('x', 1)])[0].deleted).toBe(true)
  })
  it('wykrywa, czy jest co wysłać', () => {
    expect(hasNews([item('x', 1)], [item('x', 1)])).toBe(false)
    expect(hasNews([item('x', 2)], [item('x', 1)])).toBe(true)
    expect(hasNews([item('x', 1)], [])).toBe(true)
  })
})

describe('odczyt pliku', () => {
  it('czyta własny zapis', () => {
    expect(parse(serialize([item('x', 1)]))).toEqual([item('x', 1)])
  })
  it.each(['', '{', '{}', '[]', 'null', '{"app":"co-na-obiad","schema":1,"records":[{"id":1}]}', '{"app":"co-na-obiad","schema":99,"records":[]}'])(
    'odrzuca nieprawidłową zawartość: %s',
    (t) => expect(() => parse(t)).toThrow(),
  )
})

it('podpowiada dział sklepu', () => {
  expect(guessSection('Cebula')).toBe('Warzywa i owoce')
  expect(guessSection('Passata pomidorowa')).toBe('Produkty suche')
  expect(guessSection('mięso mielone')).toBe('Mięso i ryby')
  expect(guessSection('worki na śmieci')).toBe('Inne')
})
