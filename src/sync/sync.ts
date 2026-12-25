import { useSyncExternalStore } from 'react'
import { allRecords, mergeRemote, setLocalChangeListener } from '../db'
import { parse, serialize } from './merge'
import * as g from './google'

export type Status =
  | 'niedostepna' // aplikacja zbudowana bez identyfikatora Google
  | 'niepolaczona' // brak wspólnego pliku
  | 'zaloguj' // dostęp wygasł, potrzebne dotknięcie
  | 'trwa'
  | 'aktualne'
  | 'czeka' // brak internetu
  | 'blad'

export interface SyncState {
  status: Status
  message: string | null
  file: g.DriveFile | null
  invite: string | null
  email: string | null
  pending: boolean
  lastSync: number | null
}

const KEY = { file: 'cno.file', email: 'cno.email', pending: 'cno.pending', invite: 'cno.invite' }

function readFileRef(): g.DriveFile | null {
  try {
    return JSON.parse(localStorage.getItem(KEY.file) ?? 'null')
  } catch {
    return null
  }
}

/** Link z zaproszeniem ma postać …/co-na-obiad/#plik=ID */
function readInvite(): string | null {
  const id = new URLSearchParams(location.hash.slice(1)).get('plik')
  if (id && /^[\w-]{10,}$/.test(id)) {
    localStorage.setItem(KEY.invite, id)
    history.replaceState(null, '', location.pathname)
  }
  return localStorage.getItem(KEY.invite)
}

const file = readFileRef()
let state: SyncState = {
  status: !g.CLIENT_ID ? 'niedostepna' : !file ? 'niepolaczona' : g.hasToken() ? 'trwa' : 'zaloguj',
  message: null,
  file,
  invite: readInvite(),
  email: localStorage.getItem(KEY.email),
  pending: localStorage.getItem(KEY.pending) === '1',
  lastSync: null,
}

const listeners = new Set<() => void>()
function set(patch: Partial<SyncState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
export const useSync = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  )

function setPending(pending: boolean) {
  localStorage.setItem(KEY.pending, pending ? '1' : '0')
  set({ pending })
}

let changeCounter = 0
let running: Promise<void> | null = null
let again = false

/** Jedna wymiana: pobierz, połącz, odeślij, jeśli ten telefon ma coś nowszego. */
async function exchange(fileId: string) {
  const counter = changeCounter
  const remote = parse(await g.readFile(fileId))
  const { records, needsUpload } = await mergeRemote(remote)
  if (needsUpload) {
    await g.writeFile(fileId, serialize(records))
    // Drugi telefon mógł zapisać plik w tej samej chwili. Ponowne sprawdzenie
    // odsyła nasze zmiany, jeśli zostały nadpisane.
    later(4000 + Math.random() * 3000)
  }
  if (counter === changeCounter) setPending(false)
  else again = true
}

export function sync(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      const current = state.file
      if (!current || !g.CLIENT_ID) return
      if (!g.hasToken()) return set({ status: 'zaloguj' })
      if (!navigator.onLine) return set({ status: 'czeka' })
      if (state.status !== 'aktualne') set({ status: 'trwa' })
      try {
        await exchange(current.id)
        set({ status: 'aktualne', message: null, lastSync: Date.now() })
      } catch (e) {
        if (e instanceof g.AuthError) set({ status: 'zaloguj' })
        else if (e instanceof TypeError) set({ status: 'czeka' }) // fetch bez sieci
        else set({ status: 'blad', message: (e as Error).message })
        return
      }
    } while (again)
  })().finally(() => {
    running = null
  })
  return running
}

let timer: ReturnType<typeof setTimeout> | undefined
function later(ms: number) {
  clearTimeout(timer)
  timer = setTimeout(() => void sync(), ms)
}

/** Uruchamia wymianę po zmianach, po powrocie do aplikacji i co 15 s na otwartym ekranie. */
export function startSync() {
  setLocalChangeListener(() => {
    changeCounter++
    setPending(true)
    later(800)
  })
  if (!g.CLIENT_ID) return
  void g.loadLogin().catch(() => {})
  const wake = () => {
    if (document.visibilityState === 'visible') void sync()
  }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('online', wake)
  window.addEventListener('offline', () => state.file && set({ status: 'czeka' }))
  setInterval(wake, 15_000)
  void sync()
}

/** Akcje z ekranu. Błędy trafiają do stanu jako zwykły komunikat. */
async function action(fn: () => Promise<void>) {
  set({ message: null })
  try {
    await fn()
  } catch (e) {
    set({ message: e instanceof TypeError ? 'Brak połączenia z internetem.' : (e as Error).message })
  }
}

async function ensureLogin() {
  if (!g.hasToken()) await g.login(state.email)
  if (!state.email) {
    const email = await g.myEmail()
    localStorage.setItem(KEY.email, email)
    set({ email })
  }
}

function connect(f: g.DriveFile) {
  localStorage.setItem(KEY.file, JSON.stringify(f))
  localStorage.removeItem(KEY.invite)
  set({ file: f, invite: null, status: 'trwa' })
  return sync()
}

/** Pierwsza osoba: używa wcześniejszego pliku z tego konta albo tworzy nowy. */
export const createShared = () =>
  action(async () => {
    await ensureLogin()
    const [existing] = await g.findFiles()
    await connect(existing ?? (await g.createFile(serialize(await allRecords()))))
  })

/** Druga osoba: wskazuje plik, który jej udostępniono. */
export const joinShared = () =>
  action(async () => {
    await ensureLogin()
    const f = await g.pickFile(state.invite)
    if (!f) return
    parse(await g.readFile(f.id)) // obcy plik odrzucamy przed połączeniem
    await connect(f)
  })

export const reconnect = () =>
  action(async () => {
    await ensureLogin()
    await sync()
  })

/** Odłącza ten telefon. Lista zostaje w telefonie, a plik na Dysku. */
export function disconnect() {
  for (const k of [KEY.file, KEY.email, KEY.invite]) localStorage.removeItem(k)
  g.forgetToken()
  set({ file: null, email: null, invite: null, status: 'niepolaczona', message: null, lastSync: null })
}

export const inviteLink = (id: string) => `${location.origin}${import.meta.env.BASE_URL}#plik=${id}`
