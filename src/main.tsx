import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ensureManifest, watchInstall } from './install'
import { startSync } from './sync/sync'
import './styles.css'

watchInstall()
ensureManifest()
startSync()
// Prośba, żeby przeglądarka nie usuwała danych przy braku miejsca.
void navigator.storage?.persist?.()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
