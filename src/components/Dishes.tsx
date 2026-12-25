import { useState } from 'react'
import { normalize, type Data } from '../logic/data'
import { sampleDrafts } from '../logic/samples'
import { CATEGORIES } from '../model'
import { commit, go } from '../ui'

export function Dishes({ d }: { d: Data }) {
  const [text, setText] = useState('')
  if (!d.dishes.length)
    return (
      <div className="empty">
        <p>Zapisz pierwszy obiad ze składnikami albo zacznij od gotowych przykładów, które potem zmienisz po swojemu.</p>
        <button className="primary wide" onClick={() => go('dania/nowe')}>Dodaj danie</button>
        <button className="wide" onClick={() => void commit('Dodano przykładowe dania.', sampleDrafts(d.products))}>Wstaw 9 przykładowych dań</button>
      </div>
    )
  const q = normalize(text)
  // Szukanie działa też po składniku: „kurczak” pokaże wszystkie dania z kurczakiem.
  const found = d.dishes.filter(
    (x) => normalize(x.name).includes(q) || x.ingredients.some((i) => normalize(d.productById.get(i.productId)?.name ?? '').includes(q)),
  )
  const categories = [...new Set([...CATEGORIES, ...found.map((x) => x.category)])]
  return (
    <>
      <div className="add two">
        <input type="search" aria-label="Szukaj dania lub składnika" placeholder="Danie lub składnik" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="primary" onClick={() => go('dania/nowe')}>Nowe danie</button>
      </div>
      {categories.map((c) => {
        const group = found.filter((x) => x.category === c)
        return group.length > 0 && (
          <section key={c}>
            <h2>{c}</h2>
            <ul className="picker">
              {group.map((x) => (
                <li key={x.id}><button onClick={() => go(`dania/${x.id}`)}><span className="name">{x.name}</span></button></li>
              ))}
            </ul>
          </section>
        )
      })}
      {!found.length && <p className="empty">Nic nie znaleziono.</p>}
    </>
  )
}
