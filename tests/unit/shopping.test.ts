import { describe, expect, it } from 'vitest'
import { buildData } from '../../src/logic/data'
import { addDays, daysBetween } from '../../src/logic/dates'
import { sampleDrafts } from '../../src/logic/samples'
import { computeList, cook, finishShopping, setStock, uncook } from '../../src/logic/shopping'
import { conversionFor, formatAmount, parseQuantity, shoppingUnits, splitQuantity, toBase } from '../../src/logic/units'
import { merge, parse, serialize } from '../../src/sync/merge'
import { guessUnit } from '../../src/model'
import type { AppRecord, Dish, Draft, Ingredient, Product, Unit } from '../../src/model'

const NOW = '2026-12-25'
let clock = 0
const full = (d: Draft) => ({ deleted: false, ...d, updatedAt: ++clock, deviceId: 'a' }) as AppRecord
const product = (id: string, p: Partial<Product> = {}) =>
  full({ id, type: 'produkt', name: id, section: 'Inne', unit: 'g', pack: null, tracking: 'ilosc', pieceWeight: null, glassWeight: null, ...p } as Draft)
const ing = (productId: string, amount: number | null, unit: Unit = 'g', optional = false): Ingredient => ({ productId, amount, unit, optional })
const dish = (id: string, ingredients: Ingredient[]) => full({ id, type: 'danie', name: id, category: 'Inne', servings: 4, description: '', ingredients })
const plan = (id: string, dishId: string, date = NOW, servings = 4) => full({ id, type: 'plan', date, dishId, servings, cooked: false, createdAt: 0 })
const stock = (productId: string, delta: number) => full({ id: 'start-' + productId, type: 'ruch', productId, delta, reason: 'korekta', planId: null })

class App {
  constructor(public records: AppRecord[]) {}
  get d() { return buildData(this.records, NOW) }
  save(drafts: Draft[]) { this.records = merge(this.records, drafts.map(full)) }
  list() { return Object.fromEntries(computeList(this.d).toBuy.map((r) => [r.product.id, r.label])) }
  stock(id: string) { return this.d.stock.get(id) ?? 0 }
  buyAll() {
    this.save(computeList(this.d).toBuy.map((r): Draft => ({
      id: 'k' + ++clock, type: 'zakup', name: r.product.name, quantity: r.label, section: 'Inne', done: true, createdAt: 0, auto: true, productId: r.product.id, amount: r.amount,
    })))
  }
}

/** Przykład z planu aplikacji: spaghetti i pomidorowa. */
const example = () => new App([
  product('makaron', { pack: 500 }), product('cebula', { unit: 'szt.' }), product('passata', { unit: 'szt.' }), product('mięso'),
  dish('spaghetti', [ing('makaron', 400), ing('mięso', 500), ing('cebula', 2, 'szt.'), ing('passata', 1, 'szt.')]),
  dish('pomidorowa', [ing('passata', 1, 'szt.'), ing('makaron', 200), ing('cebula', 1, 'szt.')]),
  plan('p1', 'spaghetti'), plan('p2', 'pomidorowa', '2026-12-26'),
  stock('makaron', 500), stock('cebula', 1),
])

describe('przykład z planu', () => {
  it('liczy listę zakupów', () => {
    expect(example().list()).toEqual({ makaron: '1 opak. (500 g)', cebula: '2 szt.', passata: '2 szt.', mięso: '500 g' })
  })
  it('po zakupach i ugotowaniu zostaje 400 g makaronu, które liczą się w następnym tygodniu', () => {
    const app = example()
    app.buyAll()
    expect(app.list()).toEqual({})
    app.save(finishShopping(app.d).drafts)
    expect(app.d.items).toEqual([])
    expect(app.list()).toEqual({})
    app.save(cook(app.d, 'p1'))
    app.save(cook(app.d, 'p2'))
    expect([app.stock('makaron'), app.stock('cebula'), app.stock('passata'), app.stock('mięso')]).toEqual([400, 0, 0, 0])
    app.save([plan('p3', 'pomidorowa', '2026-12-28')])
    expect(app.list()).toEqual({ cebula: '1 szt.', passata: '1 szt.' })
  })
  it('nie przelicza porcji zapisanych w starszej wersji', () => {
    const app = example()
    app.save([plan('p1', 'spaghetti', NOW, 8)])
    expect(app.list().mięso).toBe('500 g')
    app.save(cook(app.d, 'p1'))
    expect(app.stock('makaron')).toBe(100)
  })
})

describe('zmiany w trakcie', () => {
  it('zmiana planu dolicza tylko brakującą resztę, a odhaczone zostaje', () => {
    const app = example()
    app.buyAll()
    app.save([plan('p4', 'spaghetti', '2026-12-27')])
    expect(app.list().mięso).toBe('500 g')
    expect(app.d.items).toHaveLength(4)
  })
  it('gotowanie nie schodzi poniżej zera i daje się cofnąć', () => {
    const app = example()
    app.save(cook(app.d, 'p1'))
    expect(app.stock('makaron')).toBe(100)
    expect(app.stock('cebula')).toBe(0)
    app.save(uncook(app.d, 'p1'))
    expect(app.stock('makaron')).toBe(500)
    expect(app.stock('cebula')).toBe(1)
    app.save(cook(app.d, 'p1')) // ponowne ugotowanie po cofnięciu
    expect(app.stock('makaron')).toBe(100)
  })
  it('pomija dni minione, dni po okresie i ugotowane', () => {
    const app = example()
    app.save([plan('p1', 'spaghetti', '2026-12-24'), plan('p2', 'pomidorowa', '2027-02-01')])
    expect(app.list()).toEqual({})
  })
})

describe('trudne przypadki', () => {
  it('przyprawy pokazuje bez ilości i tylko gdy ich nie ma', () => {
    const app = new App([product('sól', { tracking: 'jest' }), dish('x', [ing('sól', null)]), plan('p', 'x')])
    expect(app.list()).toEqual({ sól: '' })
    app.buyAll()
    app.save(finishShopping(app.d).drafts)
    expect(app.list()).toEqual({})
    app.save(cook(app.d, 'p'))
    expect(app.stock('sól')).toBe(1)
    app.save(setStock(app.d, 'sól', 0))
    app.save([plan('p2', 'x')])
    expect(app.list()).toEqual({ sól: '' })
  })
  it('bez przelicznika pokazuje osobną ilość zamiast zgadywać', () => {
    const app = new App([product('kasza'), dish('x', [ing('kasza', 1, 'szklanka')]), dish('y', [ing('kasza', 100)]), plan('p', 'x'), plan('q', 'y')])
    expect(app.list()).toEqual({ kasza: '100 g + 1 szklanka' })
  })
  it('sumuje bez błędów zaokrągleń', () => {
    const app = new App([product('ser', { pack: 0.3 }), dish('x', [ing('ser', 0.1)]), dish('y', [ing('ser', 0.2)]), plan('p', 'x'), plan('q', 'y')])
    expect(app.list().ser).toMatch(/^1 opak/)
  })
  it('zaokrągla połówki sztuk w górę', () => {
    const app = new App([product('jajko', { unit: 'szt.' }), dish('x', [ing('jajko', 1.5, 'szt.')]), plan('p', 'x')])
    expect(app.list()).toEqual({ jajko: '2 szt.' })
  })
})

it('zamienia jednostki', () => {
  const p = { unit: 'g', pack: 500, pieceWeight: 150, glassWeight: 170 } as Product
  expect(toBase(p, 1.5, 'kg')).toBe(1500)
  expect(toBase(p, 2, 'szt.')).toBe(300)
  expect(toBase(p, 1, 'szklanka')).toBeCloseTo(170)
  expect(toBase({ unit: 'szt.', pack: null, pieceWeight: 100, glassWeight: null }, 250, 'g')).toBe(2.5)
  expect(toBase({ unit: 'szt.', pack: null, pieceWeight: null, glassWeight: null }, 250, 'g')).toBeNull()
  expect(parseQuantity(p, '0,5 kg')).toBe(500)
  expect(parseQuantity(p, 'trochę')).toBeNull()
  expect(formatAmount(1200, 'g')).toBe('1,2 kg')
})

it('daty liczy lokalnie, także przez zmianę czasu', () => {
  expect(addDays('2026-10-24', 2)).toBe('2026-10-26')
  expect(daysBetween('2026-12-28', '2027-01-03')).toHaveLength(7)
})

it('przykładowe dania są kompletne i przechodzą przez kopię zapasową', () => {
  const records = sampleDrafts([]).map(full)
  const dishes = records.filter((r): r is Dish => r.type === 'danie')
  expect(dishes).toHaveLength(9)
  const byId = new Map(records.map((r) => [r.id, r]))
  for (const x of dishes) for (const i of x.ingredients) {
    const p = byId.get(i.productId) as Product
    expect(p.tracking === 'jest').toBe(i.amount === null)
    if (i.amount) expect(toBase(p, i.amount, i.unit)).not.toBeNull()
  }
  expect(parse(serialize(records))).toEqual(records)
})

it('czyta dane z pierwszej wersji aplikacji', () => {
  const old = { id: 'x', type: 'zakup', name: 'Ser', quantity: '', section: 'Inne', done: false, createdAt: 1, updatedAt: 1, deviceId: 'a', deleted: false }
  expect(parse(JSON.stringify({ app: 'co-na-obiad', schema: 1, records: [old] }))).toEqual([old])
})

it('dobiera jednostki na liście zakupów i rozdziela zapisaną ilość', () => {
  const p = { unit: 'g', pack: 500, tracking: 'ilosc', pieceWeight: null, glassWeight: null } as Product
  expect(shoppingUnits(p)[0]).toBe('opak.')
  expect(shoppingUnits({ ...p, pack: null })[0]).toBe('g')
  expect(shoppingUnits(undefined)[0]).toBe('szt.')
  expect(shoppingUnits(p)).toEqual(expect.arrayContaining(['szt.', 'opak.', 'g', 'kg']))
  expect(splitQuantity('0,5 kg')).toEqual({ amount: '0,5', unit: 'kg' })
  expect(splitQuantity('duży')).toBeNull()
})

it('pyta tylko o potrzebny przelicznik, a po odpowiedzi umie przeliczyć', () => {
  const base = { pack: null, pieceWeight: null, glassWeight: null }
  for (const unit of ['g', 'ml', 'szt.', 'opak.'] as const) {
    const p = { ...base, unit }
    expect(toBase(p, 3, unit)).toBe(3)
    for (const u of ['szt.', 'opak.', 'g', 'dag', 'kg', 'ml', 'l', 'szklanka', 'łyżka', 'łyżeczka'] as Unit[]) {
      const c = conversionFor(p, u)
      if (c) expect(toBase({ ...p, [c.field]: 100 }, 1, u)).toBeGreaterThan(0)
    }
  }
  expect(conversionFor({ ...base, unit: 'g' }, 'szt.')?.question).toBe('Ile g ma 1 sztuka?')
  expect(conversionFor({ ...base, unit: 'g' }, 'kg')).toBeNull()
  expect(toBase({ ...base, unit: 'opak.', pieceWeight: 700 }, 350, 'g')).toBe(0.5)
  expect(toBase({ ...base, unit: 'g', pack: 700 }, 2, 'opak.')).toBe(1400)
})

it('podpowiada jednostkę po nazwie', () => {
  expect(['cebula', 'Jajka', 'papryka', 'pomidory'].map(guessUnit)).toEqual(['szt.', 'szt.', 'szt.', 'szt.'])
  expect(['makaron', 'mięso mielone', 'bułka tarta', 'papryka słodka'].map(guessUnit)).toEqual(['g', 'g', 'g', 'g'])
  expect(['mleko', 'passata pomidorowa'].map(guessUnit)).toEqual(['ml', 'opak.'])
})
