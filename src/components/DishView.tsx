import { useState } from 'react'
import { type Data } from '../logic/data'
import { addDays } from '../logic/dates'
import { formatAmount } from '../logic/units'
import type { Dish } from '../model'
import { commit, Field, go, Servings } from '../ui'

export function DishView({ d, dish }: { d: Data; dish: Dish }) {
  const [servings, setServings] = useState(d.settings.servings)
  const [date, setDate] = useState(d.today)
  return (
    <>
      <div className="split">
        <Servings value={servings} onChange={setServings} />
        <button onClick={() => go(`dania/${dish.id}/edytuj`)}>Zmień danie</button>
      </div>
      <h2>Składniki</h2>
      <ul>
        {dish.ingredients.map((i, n) => (
          <li key={n} className="plain">
            <span className="name">{d.productById.get(i.productId)?.name}{i.optional && <small> (opcjonalnie)</small>}</span>
            <span className="qty">{i.amount === null ? 'do smaku' : formatAmount((i.amount * servings) / dish.servings, i.unit)}</span>
          </li>
        ))}
      </ul>
      {dish.description && (<><h2>Przygotowanie</h2><p className="prose">{dish.description}</p></>)}
      <h2>Wstaw do planu</h2>
      <div className="split end">
        <Field label="Dzień">
          <input type="date" value={date} min={d.today} max={addDays(d.today, 365)} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <button className="primary" disabled={date < d.today} onClick={() =>
          void commit('Dodano do planu.', [{ id: crypto.randomUUID(), type: 'plan', date, dishId: dish.id, servings, cooked: false, createdAt: Date.now() }])
        }>Dodaj do planu</button>
      </div>
    </>
  )
}
