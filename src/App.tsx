import { useEffect } from 'react'
import { Dishes } from './components/Dishes'
import { DishEditor } from './components/DishEditor'
import { DishView } from './components/DishView'
import { ErrorBoundary, Loading } from './components/Failure'
import { Pantry } from './components/Pantry'
import { DishPicker, Plan } from './components/Plan'
import { ProductEditor } from './components/ProductEditor'
import { Settings } from './components/Settings'
import { Sharing } from './components/Sharing'
import { Shopping } from './components/Shopping'
import { SyncBadge } from './components/SyncBadge'
import { dayName } from './logic/dates'
import { useSync } from './sync/sync'
import { back, go, Icon, IconButton, Toast, useData, useRoute } from './ui'

const TABS = [
  { id: 'plan', label: 'Plan', icon: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4' },
  { id: 'zakupy', label: 'Zakupy', icon: 'M4 5h2l2 10h9l2-7H7M10 19.5h.01M16 19.5h.01' },
  { id: 'dania', label: 'Dania', icon: 'M5 11h14v3a5 5 0 0 1-5 5h-4a5 5 0 0 1-5-5zM3 13h2M19 13h2M10 8c-1-1.500 1-2.500 0-4M14 8c-1-1.500 1-2.500 0-4' },
  { id: 'zapasy', label: 'Zapasy', icon: 'M6 3h12v18H6zM6 10h12M9 6v1.500M9 13v3' },
]

export function App() {
  const route = useRoute()
  const data = useData()
  const { invite, file, status } = useSync()
  const [screen = invite && !file ? 'wspolna' : 'plan', id, mode] = route
  const path = route.join('/')
  useEffect(() => {
    window.scrollTo(0, 0) // w nowym Chrome zwraca Promise, więc nie może być wynikiem efektu
  }, [path])
  if (!data) return <Loading />

  const tab = TABS.find((t) => t.id === screen)
  let title = tab?.label ?? 'Plan'
  let body
  if (screen === 'zakupy') body = <Shopping d={data} />
  else if (screen === 'dania' && id) {
    const dish = data.dishById.get(id)
    if (id === 'nowe' || (dish && !dish.deleted && mode === 'edytuj')) {
      title = dish ? 'Zmień danie' : 'Nowe danie'
      body = <DishEditor key={id} d={data} dish={dish} />
    } else if (dish && !dish.deleted) {
      title = dish.name
      body = <DishView key={id} d={data} dish={dish} />
    } else body = <Dishes d={data} />
  } else if (screen === 'dania') body = <Dishes d={data} />
  else if (screen === 'zapasy' && id && data.productById.has(id)) {
    title = 'Produkt'
    body = <ProductEditor key={id} d={data} product={data.productById.get(id)!} />
  } else if (screen === 'zapasy') body = <Pantry d={data} />
  else if (screen === 'ustawienia') {
    title = 'Ustawienia'
    body = <Settings d={data} />
  } else if (screen === 'wspolna') {
    title = 'Wspólna lista'
    body = <Sharing />
  } else if (id && /^\d{4}-\d\d-\d\d$/.test(id)) {
    title = dayName(id, data.today)
    body = <DishPicker d={data} date={id} />
  } else body = <Plan d={data} />

  const nested = Boolean(id) || !tab
  return (
    <div className="app">
      <header>
        {nested && route.length > 0 && <IconButton icon="left" label="Wstecz" onClick={() => back(tab ? screen : 'plan')} />}
        <h1>{title}</h1>
        {status !== 'niedostepna' && <SyncBadge open={() => go('wspolna')} />}
        {!nested && <IconButton icon="gear" label="Ustawienia" onClick={() => go('ustawienia')} />}
      </header>
      <main>
        {/* Błąd jednego ekranu nie blokuje pozostałych zakładek. */}
        <ErrorBoundary key={path}>{body}</ErrorBoundary>
      </main>
      <Toast />
      <nav aria-label="Główne ekrany">
        {TABS.map((t) => (
          <button key={t.id} aria-current={t.id === (tab ? screen : route.length ? '' : 'plan') ? 'page' : undefined} onClick={() => go(t.id)}>
            <Icon d={t.icon} />
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
