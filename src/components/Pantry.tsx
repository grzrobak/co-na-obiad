import { useState, type FormEvent } from 'react'
import { save } from '../db'
import { findProduct, normalize, type Data } from '../logic/data'
import { setStock } from '../logic/shopping'
import { baseOf, conversionFor, formatAmount, formatNumber, parseNumber, toBase, UNITS } from '../logic/units'
import { guessSection, guessTracking, guessUnit, type Draft, type Product, type Unit } from '../model'
import { commit, ConversionField, go, IconButton, ProductInput, useReveal, withConversion } from '../ui'

export function Pantry({ d }: { d: Data }) {
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [unit, setUnit] = useState<Unit | null>(null)
  const [conversion, setConversion] = useState('')
  const [error, setError] = useState('')
  const [all, setAll] = useState(false)

  const known = findProduct(d.products, name)
  const staple = known ? known.tracking === 'jest' : guessTracking(name) === 'jest'
  const current = unit ?? known?.unit ?? guessUnit(name)
  const has = (p: Product) => (d.stock.get(p.id) ?? 0) > 0
  const q = normalize(name)
  const shown = d.products.filter((p) => (all || has(p)) && (!q || normalize(p.name).includes(q)))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Wpisz nazwę produktu.')
    const n = parseNumber(amount)
    if (!staple && !n) return setError('Podaj ilość większą od zera.')
    const drafts: Draft[] = []
    let p = known
    if (!p) {
      const draft = {
        id: crypto.randomUUID(), type: 'produkt' as const, name: name.trim(), section: guessSection(name), unit: baseOf(current),
        pack: null, pieceWeight: null, glassWeight: null, tracking: guessTracking(name),
      }
      drafts.push(draft)
      p = { ...draft, updatedAt: 0, deviceId: '', deleted: false }
    }
    const converted = withConversion(p, current, conversion)
    if (converted !== p) drafts.push((p = converted))
    const amountInBase = staple ? 1 : toBase(p, n!, current)
    if (amountInBase === null) {
      const c = conversionFor(p, current)
      return setError(c ? `${c.question} Wpisz liczbę większą od zera.` : `Produkt „${p.name}” jest liczony w innej jednostce (${p.unit}). Zmienisz ją ołówkiem przy produkcie.`)
    }
    const stock = d.stock.get(p.id) ?? 0
    drafts.push(...setStock(d, p.id, staple ? 1 : stock + amountInBase))
    await commit(`W zapasach: ${p.name}.`, drafts)
    setName('')
    setAmount('')
    setUnit(null)
    setConversion('')
    setError('')
  }

  return (
    <>
      <form className="add pantry" onSubmit={submit}>
        <ProductInput products={d.products} label="Produkt" placeholder="Co masz w domu?" value={name} onChange={setName} />
        {!staple && (
          <>
            <input inputMode="decimal" aria-label="Ilość" placeholder="Ilość" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <select aria-label="Jednostka" value={current} onChange={(e) => (setUnit(e.target.value as Unit), setConversion(''))}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
          </>
        )}
        <button className="primary">Dodaj</button>
        {!staple && <ConversionField product={known} unit={current} value={conversion} onChange={setConversion} note="Aplikacja zapamięta to dla tego produktu." />}
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="tabs" role="group" aria-label="Które produkty pokazać">
        <button aria-pressed={!all} onClick={() => setAll(false)}>W domu</button>
        <button aria-pressed={all} onClick={() => setAll(true)}>Wszystkie</button>
      </div>
      {!shown.length && <p className="empty">{q ? 'Nie ma tu takiego produktu.' : 'Wpisz, co masz w lodówce i szafkach. Te produkty nie trafią na listę zakupów.'}</p>}
      {d.settings.sections.map((s) => {
        const group = shown.filter((p) => p.section === s)
        return group.length > 0 && (
          <section key={s}>
            <h2>{s}</h2>
            <ul>{group.map((p) => <StockRow key={p.id} d={d} p={p} />)}</ul>
          </section>
        )
      })}
    </>
  )
}

function StockRow({ d, p }: { d: Data; p: Product }) {
  const stock = Math.max(0, d.stock.get(p.id) ?? 0)
  const [text, setText] = useState<string | null>(null)
  if (p.tracking === 'jest')
    return (
      <li>
        <label><input type="checkbox" checked={stock > 0} onChange={() => void save(setStock(d, p.id, stock > 0 ? 0 : 1))} /><span className="name">{p.name}</span><span className="qty">{stock > 0 ? 'jest' : 'nie ma'}</span></label>
        <IconButton icon="pencil" label={`Zmień produkt: ${p.name}`} onClick={() => go(`zapasy/${p.id}`)} />
      </li>
    )
  const value = text === null ? null : parseNumber(text)
  if (text === null)
    return (
      <li>
        <button className="stock" onClick={() => setText(formatNumber(stock))} aria-label={`Zmień ilość: ${p.name}, ${formatAmount(stock, p.unit)}`}>
          <span className="name">{p.name}</span><span className="qty">{stock > 0 ? formatAmount(stock, p.unit) : 'brak'}</span>
        </button>
        <IconButton icon="pencil" label={`Zmień produkt: ${p.name}`} onClick={() => go(`zapasy/${p.id}`)} />
      </li>
    )
  return <StockEdit d={d} p={p} stock={stock} text={text} setText={setText} value={value} />
}

function StockEdit({ d, p, stock, text, setText, value }: { d: Data; p: Product; stock: number; text: string; setText: (t: string | null) => void; value: number | null }) {
  const ref = useReveal<HTMLLIElement>()
  return (
    <li className="editing" ref={ref}>
      <form onSubmit={async (e) => {
        e.preventDefault()
        if (value === null) return
        await commit(`Poprawiono: ${p.name}.`, setStock(d, p.id, value))
        setText(null)
      }}>
        <label className="inline"><span className="name">{p.name}</span><input autoFocus inputMode="decimal" aria-label={`Ile jest: ${p.name}`} value={text} onChange={(e) => setText(e.target.value)} /> {p.unit}</label>
        <div className="row">
          <button className="primary" disabled={value === null}>Zapisz</button>
          <button type="button" onClick={() => setText(null)}>Anuluj</button>
          {stock > 0 && <button type="button" className="danger" onClick={async () => (await commit(`Skończyło się: ${p.name}.`, setStock(d, p.id, 0)), setText(null))}>Skończyło się</button>}
        </div>
      </form>
    </li>
  )
}
