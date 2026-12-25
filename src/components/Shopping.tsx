import { useState, type FormEvent, type ReactNode } from 'react'
import { save } from '../db'
import { findProduct, type Data } from '../logic/data'
import { shortDate } from '../logic/dates'
import { computeList, finishShopping, itemLabel, setStock, type ToBuy } from '../logic/shopping'
import { formatAmount, formatNumber, parseNumber, parseQuantity } from '../logic/units'
import { guessSection, type ShoppingItem } from '../model'
import { commit, IconButton, notify, ProductInput } from '../ui'

export function Shopping({ d }: { d: Data }) {
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const { toBuy, atHome } = computeList(d)
  const manual = d.items.filter((i) => !i.done)
  const done = d.items.filter((i) => i.done)
  const sectionOf = (i: ShoppingItem) => {
    const s = d.productById.get(i.productId ?? '')?.section ?? i.section
    return d.settings.sections.includes(s) ? s : 'Inne'
  }
  const nameOf = (i: ShoppingItem) => d.productById.get(i.productId ?? '')?.name ?? i.name

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const p = findProduct(d.products, name)
    await save([{
      id: crypto.randomUUID(), type: 'zakup', name: name.trim(), quantity: quantity.trim(), section: p?.section ?? guessSection(name),
      done: false, createdAt: Date.now(), auto: false, productId: p?.id ?? null,
      amount: (p && p.tracking === 'ilosc' && parseQuantity(p, quantity)) || null,
    }])
    setName('')
    setQuantity('')
    document.getElementById('nazwa')?.focus()
  }

  const tick = (r: ToBuy) =>
    save([{
      id: crypto.randomUUID(), type: 'zakup', name: r.product.name, quantity: r.label, section: r.product.section,
      done: true, createdAt: Date.now(), auto: true, productId: r.product.id, amount: r.amount,
    }])

  async function finish() {
    const { drafts, stocked } = finishShopping(d)
    await commit(stocked ? `Zakupy zakończone. Do zapasów trafiło: ${stocked}.` : 'Zakupy zakończone.', drafts)
  }

  async function share() {
    const lines = d.settings.sections.flatMap((s) => {
      const rows = [
        ...toBuy.filter((r) => r.product.section === s).map((r) => [r.product.name, r.label]),
        ...manual.filter((i) => sectionOf(i) === s).map((i) => [nameOf(i), itemLabel(d, i)]),
      ]
      return rows.length ? ['', s, ...rows.map(([n, q]) => `- ${n}${q ? `: ${q}` : ''}`)] : []
    })
    const text = ['Lista zakupów', ...lines].join('\n')
    try {
      if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        notify('Skopiowano listę.')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify('Nie udało się wysłać listy.')
    }
  }

  const row = (i: ShoppingItem, key = i.id) =>
    editing === i.id ? (
      <EditRow key={key} d={d} item={i} close={() => setEditing(null)} />
    ) : (
      <li key={key} className={i.done ? 'done' : undefined}>
        <label>
          {/* Odznaczenie pozycji z planu usuwa ją z koszyka, a lista policzy ją od nowa. */}
          <input type="checkbox" checked={i.done} onChange={() => void save([i.auto ? { ...i, deleted: true } : { ...i, done: !i.done }])} />
          <span className="name">{nameOf(i)}</span>
          <span className="qty">{itemLabel(d, i)}</span>
        </label>
        <IconButton icon="pencil" label={`Zmień: ${nameOf(i)}`} onClick={() => setEditing(i.id)} />
      </li>
    )
  const left = toBuy.length + manual.length

  const planned = (r: ToBuy, key: string) =>
    editing === r.product.id ? (
      <li key={key} className="editing">
        <div className="body">
          <p><strong>{r.product.name}</strong><br /><span className="muted">Do: {r.dishes.join(', ')}</span></p>
          <div className="row">
            <button onClick={async () => {
              const stock = Math.max(0, d.stock.get(r.product.id) ?? 0)
              await commit(`${r.product.name}: jest w domu.`, setStock(d, r.product.id, r.product.tracking === 'jest' || r.amount === null ? Math.max(1, stock) : stock + r.amount))
              setEditing(null)
            }}>Mam to w domu</button>
            <button onClick={() => setEditing(null)}>Zamknij</button>
          </div>
        </div>
      </li>
    ) : (
      <li key={key}>
        <label>
          <input type="checkbox" checked={false} onChange={() => void tick(r)} />
          <span className="name">{r.product.name}{r.optional && <small> (opcjonalnie)</small>}</span>
          <span className="qty">{r.label}</span>
        </label>
        <IconButton icon="pencil" label={`Szczegóły: ${r.product.name}`} onClick={() => setEditing(r.product.id)} />
      </li>
    )

  /**
   * Pozycje działu w stałej kolejności. Odhaczona zostaje na swoim miejscu:
   * gdyby uciekała, pod palcem pojawiałaby się następna, jeszcze pusta.
   */
  const rowsOf = (section: string): ReactNode[] => {
    const auto = [
      ...toBuy
        .filter((r) => (d.settings.sections.includes(r.product.section) ? r.product.section : 'Inne') === section)
        .map((r) => ({ name: r.product.name, node: planned(r, `p-${r.product.id}`) })),
      ...done
        .filter((i) => i.auto && sectionOf(i) === section)
        .map((i, n, list) => {
          // Ten sam klucz co przed odhaczeniem, o ile produkt nie ma jeszcze jednego wiersza.
          const alone = !toBuy.some((r) => r.product.id === i.productId) && list.findIndex((x) => x.productId === i.productId) === n
          return { name: nameOf(i), node: row(i, alone ? `p-${i.productId}` : i.id) }
        }),
    ].sort((a, b) => a.name.localeCompare(b.name, 'pl'))
    return [...auto.map((x) => x.node), ...d.items.filter((i) => !i.auto && sectionOf(i) === section).map((i) => row(i))]
  }

  return (
    <>
      <form className="add" onSubmit={submit}>
        <ProductInput id="nazwa" products={d.products} label="Produkt" placeholder="Dopisz produkt" value={name} onChange={setName} />
        <input aria-label="Ilość" placeholder="Ilość" value={quantity} onChange={(e) => setQuantity(e.target.value)} autoComplete="off" enterKeyHint="done" />
        <button className="primary">Dodaj</button>
      </form>
      <div className="split">
        <span className="muted" aria-live="polite">
          {done.length ? `W koszyku: ${done.length} z ${left + done.length}` : `Obiady do ${shortDate(d.settings.to)}`}
        </span>
        {left > 0 && <button className="link" onClick={() => void share()}>Wyślij listę</button>}
      </div>

      {left === 0 && done.length === 0 && (
        <p className="empty">{atHome.length ? 'Masz w domu wszystko, czego potrzebują zaplanowane obiady.' : 'Lista jest pusta. Zaplanuj obiady albo dopisz produkt powyżej.'}</p>
      )}
      {d.settings.sections.map((s) => {
        const rows = rowsOf(s)
        return rows.length > 0 && (
          <section key={s}>
            <h2>{s}</h2>
            <ul>{rows}</ul>
          </section>
        )
      })}

      {done.length > 0 && (
        <div className="finish">
          {left === 0 && <p className="allDone">Wszystko kupione.</p>}
          <button className="primary wide" onClick={() => void finish()}>Zakończ zakupy</button>
          <p className="muted">Odhaczone produkty trafią do zapasów{left > 0 ? ', reszta zostanie na liście' : ''}.</p>
        </div>
      )}

      {atHome.length > 0 && (
        <details>
          <summary>Masz już w domu ({atHome.length})</summary>
          <p className="muted">Potrzebne do obiadów, ale według zapasów są. Jeśli czegoś brakuje, wróci na listę.</p>
          <ul>
            {atHome.map(({ product: p }) => (
              <li key={p.id} className="plain">
                <span className="name">{p.name}</span>
                <span className="qty">{p.tracking === 'jest' ? 'jest' : formatAmount(d.stock.get(p.id) ?? 0, p.unit)}</span>
                <button className="link" aria-label={`Nie mam: ${p.name}`} onClick={() => void commit(`${p.name}: wraca na listę.`, setStock(d, p.id, 0))}>Nie mam</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}

function EditRow({ d, item, close }: { d: Data; item: ShoppingItem; close: () => void }) {
  const p = item.productId ? d.productById.get(item.productId) : undefined
  // Produkt z bazy ma ilość liczbową, żeby do zapasów trafiło tyle, ile naprawdę kupiono.
  const counted = p?.tracking === 'ilosc' && (item.auto || item.amount != null)
  const [name, setName] = useState(item.name)
  const [quantity, setQuantity] = useState(counted ? (item.amount ? formatNumber(item.amount) : '') : item.quantity)
  const [section, setSection] = useState(item.section)
  const amount = parseNumber(quantity)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (counted) {
      if (!amount) return
      await save([{ ...item, amount }])
    } else {
      if (!name.trim()) return
      const found = findProduct(d.products, name)
      await save([{
        ...item, name: name.trim(), quantity: quantity.trim(), section, productId: found?.id ?? null,
        amount: (found && found.tracking === 'ilosc' && parseQuantity(found, quantity)) || null,
      }])
    }
    close()
  }

  return (
    <li className="editing">
      <form onSubmit={submit}>
        {counted ? (
          <label className="inline"><span className="name">{p.name}</span><input autoFocus inputMode="decimal" aria-label="Ilość produktu" value={quantity} onChange={(e) => setQuantity(e.target.value)} /> {p.unit}</label>
        ) : (
          <>
            <input autoFocus aria-label="Nazwa produktu" value={name} disabled={item.auto} onChange={(e) => setName(e.target.value)} />
            <input aria-label="Ilość produktu" placeholder="Ilość" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            {!p && <select aria-label="Dział sklepu" value={section} onChange={(e) => setSection(e.target.value)}>{d.settings.sections.map((s) => <option key={s}>{s}</option>)}</select>}
          </>
        )}
        <div className="row">
          <button className="primary" disabled={counted && !amount}>Zapisz</button>
          <button type="button" onClick={close}>Anuluj</button>
          <button type="button" className="danger" onClick={() => void commit('Usunięto z listy.', [{ ...item, deleted: true }]).then(close)}>Usuń</button>
        </div>
      </form>
    </li>
  )
}
