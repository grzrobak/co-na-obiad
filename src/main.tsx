import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ErrorBoundary } from './components/Failure'
import { openStore } from './db'
import { ensureManifest, watchInstall } from './install'
import { startSync } from './sync/sync'
import { notify } from './ui'
import './styles.css'

watchInstall()
ensureManifest()
void openStore()
startSync()
// Nieudany zapis też ma być widoczny, a nie zniknąć bez śladu.
window.addEventListener('unhandledrejection', (e) => {
  notify(`Nie udało się: ${(e.reason as Error)?.message ?? e.reason}`)
})
// Prośba, żeby przeglądarka nie usuwała danych przy braku miejsca.
void navigator.storage?.persist?.()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
