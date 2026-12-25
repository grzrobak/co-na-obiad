import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { addItem, allRecords, changeItems } from '../db'
import { SECTIONS, type ShoppingItem } from '../model'

export function Shopping() {
  const records = useLiveQuery(allRecords)
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [removed, setRemoved] = useState<string[]>([])

  if (!records) return null
  const items = records.filter((r) => r.type === 'zakup' && !r.deleted).sort((a, b) => a.createdAt - b.createdAt)
  const todo = items.filter((i) => !i.done)
  const done = items.filter((i) => i.done)
  const known: readonly string[] = SECTIONS
  const sectionOf = (i: ShoppingItem) => (known.includes(i.section) ? i.section : 'Inne')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    await addItem(name.trim(), quantity.trim())
    setName('')
    setQuantity('')
    document.getElementById('nazwa')?.focus()
  }

  async function remove(ids: string[]) {
    await changeItems(ids, { deleted: true })
    setRemoved(ids)
    setEditing(null)
  }

  const row = (i: ShoppingItem) =>
    editing === i.id ? (
      <EditRow key={i.id} item={i} close={() => setEditing(null)} remove={() => void remove([i.id])} />
    ) : (
      <li key={i.id} className={i.done ? 'done' : undefined}>
        <label>
          <input type="checkbox" checked={i.done} onChange={() => void changeItems([i.id], { done: !i.done })} />
          <span className="name">{i.name}</span>
          <span className="qty">{i.quantity}</span>
        </label>
        <button className="edit" aria-label={`Zmień: ${i.name}`} onClick={() => setEditing(i.id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 19l1-4L16 5l3 3L9 18z" />
          </svg>
        </button>
      </li>
    )

  return (
    <>
      <form className="add" onSubmit={submit}>
        <input id="nazwa" aria-label="Produkt" placeholder="Co kupić?" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" enterKeyHint="done" />
        <input aria-label="Ilość" placeholder="Ilość" value={quantity} onChange={(e) => setQuantity(e.target.value)} autoComplete="off" enterKeyHint="done" />
        <button className="primary">Dodaj</button>
      </form>

      {removed.length > 0 && (
        <div className="undo" role="status">
          Usunięto z listy: {removed.length}
          <button
            onClick={() => {
              void changeItems(removed, { deleted: false })
              setRemoved([])
            }}
          >
            Cofnij
          </button>
        </div>
      )}

      {items.length === 0 && (
        <div className="empty">
          <p>Lista jest pusta. Wpisz powyżej pierwszy produkt.</p>
        </div>
      )}
      {items.length > 0 && todo.length === 0 && <p className="allDone">Wszystko kupione.</p>}

      {SECTIONS.map((s) => {
        const group = todo.filter((i) => sectionOf(i) === s)
        return (
          group.length > 0 && (
            <section key={s}>
              <h2>{s}</h2>
              <ul>{group.map(row)}</ul>
            </section>
          )
        )
      })}

      {done.length > 0 && (
        <section>
          <h2 className="split">
            Kupione ({done.length})
            <button onClick={() => void remove(done.map((i) => i.id))}>Usuń kupione</button>
          </h2>
          <ul>{done.map(row)}</ul>
        </section>
      )}
    </>
  )
}

function EditRow({ item, close, remove }: { item: ShoppingItem; close: () => void; remove: () => void }) {
  const [name, setName] = useState(item.name)
  const [quantity, setQuantity] = useState(item.quantity)
  const [section, setSection] = useState(item.section)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    await changeItems([item.id], { name: name.trim(), quantity: quantity.trim(), section })
    close()
  }

  return (
    <li className="editing">
      <form onSubmit={save}>
        <input aria-label="Nazwa produktu" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <input aria-label="Ilość produktu" placeholder="Ilość" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        <select aria-label="Dział sklepu" value={section} onChange={(e) => setSection(e.target.value)}>
          {SECTIONS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <div className="row">
          <button className="primary">Zapisz</button>
          <button type="button" onClick={close}>Anuluj</button>
          <button type="button" className="danger" onClick={remove}>Usuń</button>
        </div>
      </form>
    </li>
  )
}
