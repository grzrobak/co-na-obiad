import { useState, type FormEvent } from 'react'
import { findProduct, type Data } from '../logic/data'
import { formatNumber, parseNumber } from '../logic/units'
import { SECTIONS, type BaseUnit, type Product } from '../model'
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
  const used = d.usage.has(p.id)
  const dishes = d.dishes.filter((x) => x.ingredients.some((i) => i.productId === p.id)).map((x) => x.name)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Podaj nazwę produktu.')
    const same = findProduct(d.products, name)
    if (same && same.id !== p.id) return setError(`Masz już produkt „${same.name}”.`)
    const numbers = [pack, piece, glass].map((t) => (t.trim() ? parseNumber(t) : null))
    if ([pack, piece, glass].some((t, i) => t.trim() && !numbers[i])) return setError('Wielkość opakowania i przeliczniki muszą być liczbami większymi od zera.')
    // Po zmianie sposobu liczenia dawny stan nic nie znaczy; zostaje tylko „jest” lub „brak”.
    const stock = d.stock.get(p.id) ?? 0
    const reset = tracking !== p.tracking && stock !== 0
    const target = tracking === 'jest' ? 1 : 0
    await commit(reset && target === 0 ? 'Zapisano. Wpisz, ile tego masz.' : 'Zapisano produkt.', [
      { ...p, name: name.trim(), section, tracking, unit, pack: numbers[0], pieceWeight: numbers[1], glassWeight: numbers[2] },
      ...(reset && target !== stock ? [{ id: crypto.randomUUID(), type: 'ruch' as const, productId: p.id, delta: target - stock, reason: 'korekta' as const, planId: null }] : []),
    ])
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
          <Field label="Jednostka" hint={used ? 'Produkt jest już używany, więc jednostki nie można zmienić.' : undefined}>
            <select value={unit} disabled={used} onChange={(e) => setUnit(e.target.value as BaseUnit)}><option value="g">gramy</option><option value="ml">mililitry</option><option value="szt.">sztuki</option></select>
          </Field>
          <Field label={`Opakowanie w sklepie (${unit})`} hint="Lista zaokrągli zakupy do pełnych opakowań. Zostaw puste dla produktów na wagę."><input inputMode="decimal" value={pack} onChange={(e) => setPack(e.target.value)} /></Field>
          <Field label={`Jedna sztuka to (${unit === 'ml' ? 'ml' : 'g'})`} hint="Pozwala podawać w przepisach sztuki zamiast wagi i odwrotnie."><input inputMode="decimal" value={piece} onChange={(e) => setPiece(e.target.value)} /></Field>
          {unit !== 'szt.' && <Field label="Szklanka 250 ml waży (g)" hint="Pozwala podawać w przepisach szklanki i łyżki."><input inputMode="decimal" value={glass} onChange={(e) => setGlass(e.target.value)} /></Field>}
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
