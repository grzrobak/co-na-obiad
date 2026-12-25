import { useState } from 'react'
import { save } from '../db'
import { normalize, type Data } from '../logic/data'
import { addDays, dayName, daysBetween, shortDate } from '../logic/dates'
import { availability, drawDish } from '../logic/draw'
import { cook, uncook } from '../logic/shopping'
import type { Dish, PlanEntry } from '../model'
import { commit, Field, go, IconButton, Servings } from '../ui'

export function Plan({ d }: { d: Data }) {
  const { settings } = d
  const [custom, setCustom] = useState(false)
  const [drawing, setDrawing] = useState<string | null>(null)
  const days = daysBetween(settings.from, settings.to)
  const length = days.length
  const setRange = (from: string, to: string) => void save([{ ...settings, from, to }])
  const overdue = d.plan.filter((e) => !e.cooked && e.date < d.today)
  const shown = (e: PlanEntry) => e.cooked || e.date >= d.today
  const waiting = d.plan.filter((e) => !e.cooked && e.date >= d.today && e.date <= settings.to).length

  if (!d.dishes.length && !d.plan.length)
    return (
      <div className="empty">
        <p>Najpierw dodaj swoje obiady. Potem ułożysz je tu na kolejne dni, a aplikacja policzy zakupy.</p>
        <button className="primary" onClick={() => go('dania')}>Dodaj dania</button>
      </div>
    )

  return (
    <>
      <div className="range">
        <IconButton icon="left" label="Wcześniejszy okres" disabled={settings.from <= d.today} onClick={() => {
          const from = addDays(settings.from, -length) < d.today ? d.today : addDays(settings.from, -length)
          setRange(from, addDays(from, length - 1))
        }} />
        <button aria-expanded={custom} onClick={() => setCustom(!custom)}>
          {shortDate(settings.from)} – {shortDate(settings.to)}
        </button>
        <IconButton icon="right" label="Następny okres" onClick={() => setRange(addDays(settings.from, length), addDays(settings.to, length))} />
      </div>
      {custom && (
        <div className="card dates">
          <Field label="Od">
            <input type="date" value={settings.from} min={d.today} onChange={(e) => {
              const from = e.target.value
              if (from) setRange(from, settings.to < from ? addDays(from, 6) : settings.to > addDays(from, 61) ? addDays(from, 61) : settings.to)
            }} />
          </Field>
          <Field label="Do">
            <input type="date" value={settings.to} min={settings.from} max={addDays(settings.from, 61)} onChange={(e) => {
              const to = e.target.value
              if (to >= settings.from && to <= addDays(settings.from, 61)) setRange(settings.from, to)
            }} />
          </Field>
        </div>
      )}

      {d.items.some((i) => i.done) && (
        <div className="card split notice">
          <span>Zakończ zakupy, zanim oznaczysz obiad jako ugotowany. Inaczej zapasy będą zawyżone.</span>
          <button onClick={() => go('zakupy')}>Do zakupów</button>
        </div>
      )}
      {overdue.length > 0 && (
        <section>
          <h2>Z poprzednich dni</h2>
          <p className="muted">Oznacz, co było ugotowane, żeby zapasy się zgadzały.</p>
          {overdue.map((e) => (
            <div className="card entry" key={e.id}>
              <strong>{d.dishById.get(e.dishId)?.name}</strong> <span className="muted">{shortDate(e.date)}</span>
              <div className="row">
                <button onClick={() => void commit('Ugotowane. Zapasy zaktualizowane.', cook(d, e.id))}>Ugotowane</button>
                <button onClick={() => void commit('Przełożono na dziś.', [{ ...e, date: d.today }])}>Na dziś</button>
                <button className="danger" onClick={() => void commit('Usunięto z planu.', [{ ...e, deleted: true }])}>Usuń</button>
              </div>
            </div>
          ))}
        </section>
      )}

      {days.map((date) => (
        <section key={date} aria-label={dayName(date, d.today)}>
          <h2>{dayName(date, d.today)}</h2>
          {d.plan.filter((e) => e.date === date && shown(e)).map((e) => <Entry key={e.id} d={d} e={e} />)}
          {drawing === date ? (
            <Draw d={d} date={date} close={() => setDrawing(null)} />
          ) : (
            <div className="dayActions">
              <button className="addRow" onClick={() => go(`plan/${date}`)}>+ Dodaj obiad</button>
              {d.dishes.length > 0 && <button className="addRow" onClick={() => setDrawing(date)}>Wylosuj</button>}
            </div>
          )}
        </section>
      ))}
      {waiting > 0 && (
        <button className="primary wide" onClick={() => go('zakupy')}>Zobacz listę zakupów</button>
      )}
    </>
  )
}

const planDraft = (d: Data, date: string, dish: Dish) => ({
  id: crypto.randomUUID(), type: 'plan' as const, date, dishId: dish.id, servings: d.settings.servings, cooked: false, createdAt: Date.now(),
})

const STOCK_KEY = 'cno.drawFromStock'

/** Propozycja dla niezdecydowanych; do planu trafia dopiero po przyjęciu. */
function Draw({ d, date, close }: { d: Data; date: string; close: () => void }) {
  const [category, setCategory] = useState<string | null>(null)
  const [fromStock, setFromStock] = useState(() => localStorage.getItem(STOCK_KEY) === '1')
  const [seen, setSeen] = useState<string[]>(() => {
    const first = drawDish(d, date, null, [], fromStock)
    return first ? [first.id] : []
  })
  const dish = d.dishes.find((x) => x.id === seen.at(-1))
  const categories = [...new Set(d.dishes.map((x) => x.category))].sort((a, b) => a.localeCompare(b, 'pl'))
  const options = d.dishes.filter((x) => (category ? x.category === category : true)).length

  const { score, missing } = dish ? availability(d)(dish) : { score: 0, missing: [] }

  const draw = (c: string | null, before: string[], stock = fromStock) => {
    const next = drawDish(d, date, c, before, stock)
    if (next) setSeen([...before.filter((id) => id !== next.id), next.id])
  }

  return (
    <div className="card draw">
      {categories.length > 1 && (
        <select aria-label="Co losować" value={category ?? ''} onChange={(e) => {
          const c = e.target.value || null
          setCategory(c)
          draw(c, [])
        }}>
          <option value="">Dowolny obiad</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
      )}
      <label className="switch">
        <span>Najpierw z tego, co mam w domu</span>
        <input type="checkbox" role="switch" checked={fromStock} onChange={(e) => {
          const on = e.target.checked
          localStorage.setItem(STOCK_KEY, on ? '1' : '0')
          setFromStock(on)
          draw(category, [], on)
        }} />
      </label>
      <div aria-live="polite">
        <p className="drawn">{dish?.name}</p>
        {dish && fromStock && (
          <p className="muted">
            {!missing.length ? 'Masz wszystkie składniki.' : `${score === 0 ? 'Nie masz w domu głównych składników. ' : ''}Do kupienia: ${missing.join(', ')}.`}
          </p>
        )}
      </div>
      <div className="row">
        <button className="primary" disabled={!dish} onClick={async () => {
          if (!dish) return
          await commit(`Dodano: ${dish.name}.`, [planDraft(d, date, dish)])
          close()
        }}>Dodaj do planu</button>
        <button disabled={options < 2} onClick={() => draw(category, seen)}>Losuj inne</button>
        <button onClick={close}>Anuluj</button>
      </div>
    </div>
  )
}

function Entry({ d, e }: { d: Data; e: PlanEntry }) {
  const [more, setMore] = useState(false)
  const dish = d.dishById.get(e.dishId)
  if (e.cooked)
    return (
      <div className="card entry cooked">
        <span>{dish?.name}</span>
        <button onClick={() => void commit('Cofnięto. Składniki wróciły do zapasów.', uncook(d, e.id))}>Cofnij ugotowanie</button>
      </div>
    )
  return (
    <div className="card entry">
      <div className="split">
        <button className="link" onClick={() => go(`dania/${e.dishId}`)}>{dish?.name}</button>
        <IconButton icon="pencil" label={`Zmień w planie: ${dish?.name}`} onClick={() => setMore(!more)} />
      </div>
      <div className="split">
        <Servings value={e.servings} onChange={(servings) => void save([{ ...e, servings }])} />
        <button onClick={() => void commit('Ugotowane. Zapasy zaktualizowane.', cook(d, e.id))}>Ugotowane</button>
      </div>
      {more && (
        <div className="split end">
          <Field label="Przenieś na dzień">
            <input type="date" value={e.date} min={d.today} onChange={(ev) => ev.target.value >= d.today && void commit('Przeniesiono obiad.', [{ ...e, date: ev.target.value }])} />
          </Field>
          <button className="danger" onClick={() => void commit('Usunięto z planu.', [{ ...e, deleted: true }])}>Usuń z planu</button>
        </div>
      )}
    </div>
  )
}

export function DishPicker({ d, date }: { d: Data; date: string }) {
  const [text, setText] = useState('')
  const dishes = d.dishes.filter((x) => normalize(x.name).includes(normalize(text)))
  return (
    <>
      <input className="wide" type="search" aria-label="Szukaj dania" placeholder="Szukaj dania" value={text} onChange={(e) => setText(e.target.value)} />
      <ul className="picker">
        {dishes.map((x) => (
          <li key={x.id}>
            <button onClick={async () => {
              await commit(`Dodano: ${x.name}.`, [planDraft(d, date, x)])
              history.back()
            }}>
              <span className="name">{x.name}</span>
              <span className="muted">{x.category}</span>
            </button>
          </li>
        ))}
      </ul>
      {!dishes.length && <p className="empty">{text ? 'Nie ma takiego dania.' : 'Nie masz jeszcze żadnych dań.'}</p>}
      <button className="wide" onClick={() => go('dania/nowe')}>Dodaj nowe danie</button>
    </>
  )
}
