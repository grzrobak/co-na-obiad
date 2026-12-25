import { useState } from 'react'
import { Shopping } from './components/Shopping'
import { Sharing } from './components/Sharing'
import { SyncBadge } from './components/SyncBadge'
import { useSync } from './sync/sync'

const TABS = [
  { id: 'plan', label: 'Plan', icon: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4' },
  { id: 'zakupy', label: 'Zakupy', icon: 'M4 5h2l2 10h9l2-7H7M10 19.5h.01M16 19.5h.01' },
  { id: 'dania', label: 'Dania', icon: 'M5 11h14v3a5 5 0 0 1-5 5h-4a5 5 0 0 1-5-5zM3 13h2M19 13h2M10 8c-1-1.500 1-2.500 0-4M14 8c-1-1.500 1-2.500 0-4' },
  { id: 'zapasy', label: 'Zapasy', icon: 'M6 3h12v18H6zM6 10h12M9 6v1.500M9 13v3' },
] as const

const SOON: Record<string, string> = {
  plan: 'Tu wybierzesz obiady na kolejne dni, a aplikacja policzy z nich listę zakupów.',
  dania: 'Tu zapiszesz swoje obiady razem ze składnikami.',
  zapasy: 'Tu zobaczysz, co jest w domu. Te produkty nie trafią na listę zakupów.',
}

type Tab = (typeof TABS)[number]['id']

export function App() {
  const [tab, setTab] = useState<Tab>('zakupy')
  const { invite, file } = useSync()
  const [sharing, setSharing] = useState(Boolean(invite && !file))
  const title = sharing ? 'Wspólna lista' : TABS.find((t) => t.id === tab)!.label

  return (
    <div className="app">
      <header>
        <h1>{title}</h1>
        <SyncBadge open={() => setSharing(true)} />
      </header>
      <main>
        {sharing ? (
          <Sharing />
        ) : tab === 'zakupy' ? (
          <Shopping />
        ) : (
          <div className="empty">
            <p>{SOON[tab]}</p>
            <p className="muted">Ta część powstanie w kolejnym etapie.</p>
          </div>
        )}
      </main>
      <nav aria-label="Główne ekrany">
        {TABS.map((t) => (
          <button
            key={t.id}
            aria-current={!sharing && tab === t.id ? 'page' : undefined}
            onClick={() => {
              setTab(t.id)
              setSharing(false)
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={t.icon} />
            </svg>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
