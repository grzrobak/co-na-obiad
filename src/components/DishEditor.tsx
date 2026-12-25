import { useState, type FormEvent } from 'react'
import { findProduct, type Data } from '../logic/data'
import { baseOf, formatNumber, parseNumber, UNITS, unitsFor } from '../logic/units'
import { CATEGORIES, guessSection, guessTracking, type Dish, type Draft, type Ingredient, type Unit } from '../model'
import { back, commit, Field, go, IconButton, ProductInput, Servings } from '../ui'

interface Row {
  key: string
  name: string
  amount: string
  unit: Unit
  optional: boolean
}
const emptyRow = (): Row => ({ key: crypto.randomUUID(), name: '', amount: '', unit: 'g', optional: false })

export function DishEditor({ d, dish }: { d: Data; dish: Dish | undefined }) {
  const [name, setName] = useState(dish?.name ?? '')
  const [category, setCategory] = useState(dish?.category ?? 'Drugie danie')
  const [servings, setServings] = useState(dish?.servings ?? d.settings.servings)
  const [description, setDescription] = useState(dish?.description ?? '')
  const [rows, setRows] = useState<Row[]>(() => [
    ...(dish?.ingredients ?? []).map((i) => ({
      key: crypto.randomUUID(),
      name: d.productById.get(i.productId)?.name ?? '',
      amount: i.amount === null ? '' : formatNumber(i.amount),
      unit: i.unit,
      optional: i.optional,
    })),
    emptyRow(),
  ])
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)

  const change = (key: string, patch: Partial<Row>) =>
    setRows((old) => {
      const next = old.map((r) => {
        if (r.key !== key) return r
        const row = { ...r, ...patch }
        const p = patch.name !== undefined ? findProduct(d.products, row.name) : undefined
        if (p && p.tracking === 'ilosc' && !unitsFor(p).includes(row.unit)) row.unit = p.unit
        return row
      })
      return next.at(-1)!.name.trim() ? [...next, emptyRow()] : next
    })

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Podaj nazwę dania.')
    const products = [...d.products]
    const drafts: Draft[] = []
    const ingredients: Ingredient[] = []
    for (const r of rows) {
      if (!r.name.trim()) {
        if (r.amount.trim()) return setError('Jeden ze składników ma ilość, ale nie ma nazwy.')
        continue
      }
      const productName = r.name.trim()
      const amount = r.amount.trim() ? parseNumber(r.amount) : null
      if (r.amount.trim() && !amount) return setError(`Ilość przy „${productName}” musi być liczbą większą od zera.`)
      let p = findProduct(products, productName)
      if (!p) {
        const draft = {
          id: crypto.randomUUID(), type: 'produkt' as const, name: productName, section: guessSection(productName), unit: baseOf(r.unit),
          pack: null, pieceWeight: null, glassWeight: null, tracking: amount === null ? ('jest' as const) : guessTracking(productName),
        }
        drafts.push(draft)
        products.push((p = { ...draft, updatedAt: 0, deviceId: '', deleted: false }))
      }
      if (ingredients.some((i) => i.productId === p.id)) return setError(`„${p.name}” jest na liście dwa razy. Zostaw jedną pozycję z łączną ilością.`)
      ingredients.push({ productId: p.id, amount, unit: r.unit, optional: r.optional })
    }
    if (!ingredients.length) return setError('Dodaj przynajmniej jeden składnik.')
    const id = dish?.id ?? crypto.randomUUID()
    drafts.push({ id, type: 'danie', name: name.trim(), category, servings, description: description.trim(), ingredients })
    await commit('Zapisano danie.', drafts)
    if (dish) history.back()
    else location.replace(`#/dania/${id}`)
  }

  const planned = dish ? d.plan.filter((e) => e.dishId === dish.id && !e.cooked) : []

  return (
    <form className="editor" onSubmit={submit}>
      <Field label="Nazwa"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="split end">
        <Field label="Rodzaj">
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {[...new Set([...CATEGORIES, category])].map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Servings value={servings} onChange={setServings} label="Na ile porcji jest przepis" />
      </div>

      <h2>Składniki na {servings} porc.</h2>
      <p className="muted">Zostaw ilość pustą, jeśli składnik jest do smaku.</p>
      {rows.map((r, n) => {
        const p = findProduct(d.products, r.name)
        const units = p && p.tracking === 'ilosc' ? unitsFor(p) : UNITS
        return (
          <div className="card ingredient" key={r.key} role="group" aria-label={r.name || 'Nowy składnik'}>
            <ProductInput products={d.products} label={`Składnik ${n + 1}`} placeholder="Nowy składnik" value={r.name} onChange={(v) => change(r.key, { name: v })} />
            {r.name.trim() && (
              <div className="amounts">
                <input inputMode="decimal" aria-label={`Ilość ${n + 1}`} placeholder="Ilość" value={r.amount} onChange={(e) => change(r.key, { amount: e.target.value })} />
                <select aria-label={`Jednostka ${n + 1}`} value={r.unit} onChange={(e) => change(r.key, { unit: e.target.value as Unit })}>
                  {(units.includes(r.unit) ? units : [r.unit, ...units]).map((u) => <option key={u}>{u}</option>)}
                </select>
                <label className="check"><input type="checkbox" checked={r.optional} onChange={(e) => change(r.key, { optional: e.target.checked })} />opcjonalnie</label>
                <IconButton icon="close" label={`Usuń składnik: ${r.name}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} />
              </div>
            )}
          </div>
        )
      })}

      <Field label="Przygotowanie (opcjonalnie)"><textarea rows={5} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="primary">Zapisz danie</button>
        <button type="button" onClick={() => back('dania')}>Anuluj</button>
        {dish && !confirming && <button type="button" className="danger" onClick={() => setConfirming(true)}>Usuń danie</button>}
      </div>
      {dish && confirming && (
        <div className="card">
          <p>Usunąć „{dish.name}”?{planned.length > 0 && ` Zniknie też z planu (${planned.length}×).`}</p>
          <div className="row">
            <button type="button" className="danger" onClick={async () => {
              await commit('Usunięto danie.', [{ ...dish, deleted: true }, ...planned.map((e): Draft => ({ ...e, deleted: true }))])
              go('dania')
            }}>Tak, usuń</button>
            <button type="button" onClick={() => setConfirming(false)}>Nie</button>
          </div>
        </div>
      )}
    </form>
  )
}
