import { useSyncExternalStore } from 'react'
import { dbHealth } from './db'

interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let prompt: InstallPrompt | null = null
/** Czy Chrome w ogóle zgłosił gotowość do instalacji od otwarcia strony. */
let offered = false
let installed = false
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

let linkAdded = false
/**
 * Bez odnośnika do manifestu Chrome odmawia instalacji. Na części telefonów coś
 * (np. filtr reklam) usuwa go ze strony, dlatego w razie braku wstawiamy go sami.
 */
export function ensureManifest() {
  if (document.querySelector('link[rel=manifest]')) return
  const link = document.createElement('link')
  link.rel = 'manifest'
  link.href = `${import.meta.env.BASE_URL}manifest.webmanifest`
  document.head.append(link)
  linkAdded = true
}

/** Chrome zgłasza to raz, krótko po otwarciu, dlatego nasłuch rusza przed interfejsem. */
export function watchInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    prompt = e as InstallPrompt
    offered = true
    changed()
  })
  window.addEventListener('appinstalled', () => {
    prompt = null
    installed = true
    changed()
  })
}

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches

export type InstallState = 'aplikacja' | 'zainstalowana' | 'gotowa' | 'niedostepna'
const read = (): InstallState => (isStandalone() ? 'aplikacja' : installed ? 'zainstalowana' : prompt ? 'gotowa' : 'niedostepna')
export const useInstall = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), read)

export async function install(): Promise<string> {
  const p = prompt
  if (!p) return 'Chrome nie zgłosił gotowości do instalacji.'
  prompt = null // zgłoszenia można użyć tylko raz
  try {
    await p.prompt()
    const { outcome } = await p.userChoice
    return outcome === 'accepted' ? 'Zgoda przyjęta, Chrome instaluje aplikację.' : 'Instalacja anulowana.'
  } catch (e) {
    return `Chrome odmówił: ${(e as Error).message}`
  } finally {
    changed()
  }
}

/** Zbiera to, co Chrome sprawdza przed instalacją. Bez danych z aplikacji. */
export async function diagnose(): Promise<string> {
  const lines = [`Zgłoszenie instalacji: ${offered ? 'tak' : 'nie'}`, `Tryb: ${isStandalone() ? 'aplikacja' : 'karta'}`]
  lines.push(`Odnośnik do manifestu: ${linkAdded ? 'brakowało, dodany przez aplikację' : 'w stronie'}`)
  const link = document.querySelector<HTMLLinkElement>('link[rel=manifest]')
  if (!link) lines.push('Manifest: odnośnik znów usunięty')
  else
    try {
      const res = await fetch(link.href, { cache: 'no-store' })
      const manifest = await res.json()
      lines.push(`Manifest: ${res.status}, ${res.headers.get('content-type')}, zakres ${manifest.scope}`)
      for (const icon of manifest.icons) {
        const r = await fetch(new URL(icon.src, link.href), { cache: 'no-store' })
        const size = await createImageBitmap(await r.blob()).then((b) => `${b.width}x${b.height}`, () => 'nieczytelna')
        lines.push(`Ikona ${icon.src}: ${r.status}, ${size}`)
      }
    } catch (e) {
      lines.push(`Manifest: błąd, ${(e as Error).message}`)
    }
  const reg = await navigator.serviceWorker?.getRegistration()
  lines.push(`Praca offline: ${reg?.active ? 'aktywna' : 'nieaktywna'}, ${navigator.serviceWorker?.controller ? 'steruje stroną' : 'nie steruje stroną'}`)
  lines.push(
    dbHealth.stalls
      ? `Baza danych: zacięcia ${dbHealth.stalls}, ostatnie ${new Date(dbHealth.lastStall!).toLocaleTimeString('pl')}, ${dbHealth.lastError}`
      : 'Baza danych: bez zacięć',
  )
  lines.push(`Wersja: ${__BUILD__}`, navigator.userAgent)
  return lines.join('\n')
}
