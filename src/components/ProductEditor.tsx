import { useState, type FormEvent } from 'react'
import { findProduct, round, type Data } from '../logic/data'
import { formatAmount, formatNumber, parseNumber, toBase } from '../logic/units'
import { SECTIONS, type BaseUnit, type Draft, type Product } from '../model'
import { back, commit, Field, go } from '../ui'

const text = (n: number | null) => (n === null ? '' : formatNumber(n))

export function ProductEditor({ d, product: p }: { d: Data; product: Product }) {
  const [name, setName] = useState(p.name)
  const [section, setSection] = useState(p.section)
  const [tracking, setTracking] = useState(p.tracking)
  const [unit, setUnit] = useState(p.unit)
  const [pack, setPack] = useState(text(p.pack))
  const [piece, setPiece] = useState(text(p.pieceWeight))
  const [glass, setGlass] = useState(text(p.glassWeight))
  const [error, setError] = useState('')
  const stock = d.stock.get(p.id) ?? 0
  const dishes = d.dishes.filter((x) => x.ingredients.some((i) => i.productId === p.id)).map((x) => x.name)

  /** Ilość w dawnej jednostce przeliczona na nową; 0, gdy brakuje przelicznika. */
  const convert = (next: Product, amount: number) =>
    // Wielkość opakowania sprzed zmiany mówi, ile starych jednostek mieści nowe opakowanie.
    round(unit === 'opak.' && p.pack ? amount / p.pack : (toBase(next, amount, p.unit) ?? 0))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Podaj nazwę produktu.')
    const same = findProduct(d.products, name)
    if (same && same.id !== p.id) return setError(`Masz już produkt „${same.name}”.`)
    const numbers = [pack, piece, glass].map((t) => (t.trim() ? parseNumber(t) : null))
    if ([pack, piece, glass].some((t, i) => t.trim() && !numbers[i])) return setError('Wielkość opakowania i przeliczniki muszą być liczbami większymi od zera.')
    const next: Product = { ...p, name: name.trim(), section, tracking, unit, pack: unit === 'opak.' ? null : numbers[0], pieceWeight: numbers[1], glassWeight: numbers[2] }
    const drafts: Draft[] = [next]
    let message = 'Zapisano produkt.'
    if (tracking !== p.tracking || unit !== p.unit) {
      // Dawne ruchy są w starej jednostce, więc zastępuje je jeden, przeliczony na nową.
      const converted = tracking === 'jest' ? (stock > 0 ? 1 : 0) : p.tracking === 'jest' ? 0 : convert(next, stock)
      drafts.push(...d.moves.filter((m) => m.productId === p.id).map((m): Draft => ({ ...m, deleted: true })))
      if (converted) drafts.push({ id: crypto.randomUUID(), type: 'ruch', productId: p.id, delta: round(converted), reason: 'korekta', planId: null })
      if (stock > 0 && !converted) message = 'Zapisano. Wpisz w zapasach, ile tego masz.'
      for (const i of d.items) if (i.productId === p.id && i.amount) drafts.push({ ...i, amount: tracking === 'jest' ? null : convert(next, i.amount) || null })
    }
    await commit(message, drafts)
    history.back()
  }

  return (
    <form className="editor" onSubmit={submit}>
      <Field label="Nazwa"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Dział sklepu"><select value={section} onChange={(e) => setSection(e.target.value)}>{SECTIONS.map((s) => <option key={s}>{s}</option>)}</select></Field>
      <Field label="Jak liczyć zapas">
        <select value={tracking} onChange={(e) => setTracking(e.target.value as Product['tracking'])}>
          <option value="ilosc">Dokładna ilość</option>
          <option value="jest">Tylko „jest” lub „nie ma”</option>
        </select>
      </Field>
      {tracking === 'ilosc' && (
        <>
          <Field label="Jednostka" hint={stock > 0 && unit !== p.unit ? `Masz teraz ${formatAmount(stock, p.unit)}. Podaj niżej przelicznik, to zapas przeliczy się sam.` : 'W tej jednostce produkt jest na liście zakupów i w zapasach.'}>
            <select value={unit} onChange={(e) => {
              const next = e.target.value as BaseUnit
              setUnit(next)
              setPack(next === p.unit ? text(p.pack) : '')
              // Przy przejściu na opakowania ich dawna wielkość staje się przelicznikiem.
              setPiece(next === 'opak.' ? text(p.pack) : text(p.pieceWeight))
            }}>
              <option value="szt.">sztuki</option><option value="opak.">opakowania</option><option value="g">gramy</option><option value="ml">mililitry</option>
            </select>
          </Field>
          {unit !== 'opak.' && <Field label={`Opakowanie w sklepie (${unit})`} hint="Lista zaokrągli zakupy do pełnych opakowań. Zostaw puste dla produktów na wagę."><input inputMode="decimal" value={pack} onChange={(e) => setPack(e.target.value)} /></Field>}
          <Field label={unit === 'opak.' ? 'Jedno opakowanie to (g lub ml)' : `Jedna sztuka to (${unit === 'ml' ? 'ml' : 'g'})`} hint="Pozwala podawać w przepisach wagę i odwrotnie."><input inputMode="decimal" value={piece} onChange={(e) => setPiece(e.target.value)} /></Field>
          {(unit === 'g' || unit === 'ml') && <Field label="Szklanka 250 ml waży (g)" hint="Pozwala podawać w przepisach szklanki i łyżki."><input inputMode="decimal" value={glass} onChange={(e) => setGlass(e.target.value)} /></Field>}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="primary">Zapisz</button>
        <button type="button" onClick={() => back('zapasy')}>Anuluj</button>
        <button type="button" className="danger" disabled={dishes.length > 0} onClick={async () => (await commit('Usunięto produkt.', [{ ...p, deleted: true }]), go('zapasy'))}>Usuń</button>
      </div>
      {dishes.length > 0 && <p className="muted">Nie można usunąć, bo jest w daniach: {dishes.join(', ')}.</p>}
    </form>
  )
}
