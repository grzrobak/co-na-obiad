import Dexie, { type EntityTable } from 'dexie'
import { hasNews, isNewer, merge, parse, serialize } from './sync/merge'
import type { AppRecord, Draft } from './model'

/*
 * Dane żyją w pamięci aplikacji, a zapisują się w dwóch miejscach:
 *  - w localStorage: od razu, cała kopia, z niej aplikacja startuje,
 *  - w IndexedDB: w tle, jako trwalszy i pojemniejszy magazyn.
 * Na niektórych telefonach IndexedDB potrafi się zaciąć na minuty. Ekran nigdy na
 * nią nie czeka, a obie kopie łączą się rekord po rekordzie, więc nic nie ginie.
 *
 * Wszystkie strony na <konto>.github.io dzielą jedną pamięć przeglądarki,
 * dlatego baza i klucze mają własny przedrostek.
 */
const MIRROR = 'cno.data'
const DB_TIMEOUT = 5000

const db = new Dexie('co-na-obiad') as Dexie & { records: EntityTable<AppRecord, 'id'> }
db.version(1).stores({ records: 'id, type' })

function loadDeviceId(): string {
  const key = 'cno.device'
  const id = localStorage.getItem(key) ?? crypto.randomUUID()
  localStorage.setItem(key, id)
  return id
}
export const deviceId = loadDeviceId()

let records = new Map<string, AppRecord>()
/** Stan dla ekranu; null, dopóki nic nie wczytano. */
let view: AppRecord[] | null = null
const listeners = new Set<() => void>()
export const getRecords = () => view
export const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
function publish() {
  view = [...records.values()]
  listeners.forEach((l) => l())
}

/** Przyjmuje nowsze rekordy i mówi, czy coś się zmieniło. */
function absorb(incoming: AppRecord[]): boolean {
  let changed = false
  for (const r of incoming) {
    const own = records.get(r.id)
    if (!own || isNewer(r, own)) {
      records.set(r.id, r)
      changed = true
    }
  }
  return changed
}

/* ---- Kopia w localStorage ---- */

let lastMirror: string | null = null
let mirrorWorks = true

function readMirror(): AppRecord[] | null {
  const raw = localStorage.getItem(MIRROR)
  if (raw === null || raw === lastMirror) return null
  try {
    const list = parse(raw)
    lastMirror = raw
    return list
  } catch {
    return null // uszkodzoną kopię zastąpi następny zapis, a dane są jeszcze w IndexedDB
  }
}

function writeMirror() {
  // Druga otwarta kopia aplikacji mogła coś w tym czasie dopisać.
  const other = readMirror()
  if (other) absorb(other)
  const raw = serialize([...records.values()])
  try {
    localStorage.setItem(MIRROR, raw)
    lastMirror = raw
    mirrorWorks = true
  } catch {
    mirrorWorks = false
  }
}

/* ---- IndexedDB w tle ---- */

const dirty = new Map<string, AppRecord>()
let flushing: Promise<void> | null = null
let retry: ReturnType<typeof setTimeout> | undefined
export const dbHealth = { stalls: 0, lastStall: null as number | null, lastError: '' }

function withTimeout<T>(work: PromiseLike<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('baza danych w telefonie nie odpowiada')), DB_TIMEOUT)
    work.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    )
  })
}

/** Zamyka połączenie, żeby aplikacja w tle nie blokowała bazy innym oknom. */
const release = () => db.close({ disableAutoOpen: false })

function flush(): Promise<void> {
  clearTimeout(retry)
  flushing ??= (async () => {
    try {
      while (dirty.size) {
        const batch = [...dirty.values()]
        await withTimeout(
          db.transaction('rw', db.records, async () => {
            const stored = await db.records.bulkGet(batch.map((r) => r.id))
            await db.records.bulkPut(batch.filter((r, i) => !stored[i] || isNewer(r, stored[i])))
          }),
        )
        for (const r of batch) if (dirty.get(r.id) === r) dirty.delete(r.id)
      }
    } catch (e) {
      dbHealth.stalls++
      dbHealth.lastStall = Date.now()
      dbHealth.lastError = (e as Error).message
      retry = setTimeout(() => void flush().catch(() => {}), 15_000)
      throw e
    } finally {
      release()
      flushing = null
    }
  })()
  return flushing
}

async function persist(changed: AppRecord[]) {
  for (const r of changed) dirty.set(r.id, r)
  writeMirror()
  publish()
  const done = flush()
  if (mirrorWorks) done.catch(() => {}) // zmiana jest już bezpieczna, baza nadrobi później
  else await done // jedyna kopia: o niepowodzeniu trzeba powiedzieć
}

/** Wczytuje dane; ekran rusza z pierwszego źródła, które odpowie. */
export async function openStore() {
  const mirror = readMirror()
  if (mirror) {
    absorb(mirror)
    publish()
  }
  for (;;) {
    try {
      const stored = await withTimeout(db.records.toArray())
      release()
      const missing = merge([...records.values()], []).filter((r) => hasNews([r], stored))
      const news = absorb(stored)
      if (news || !view) publish()
      if (news || !mirror) writeMirror()
      for (const r of missing) dirty.set(r.id, r)
      if (dirty.size) await flush()
      return
    } catch (e) {
      dbHealth.stalls++
      dbHealth.lastStall = Date.now()
      dbHealth.lastError = (e as Error).message
      release()
      await new Promise((r) => setTimeout(r, 5000))
    }
  }
}

/** Zmiany z drugiego okna aplikacji. */
function refresh() {
  const other = readMirror()
  if (other && absorb(other)) publish()
}
window.addEventListener('storage', (e) => e.key === MIRROR && refresh())
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refresh()
})

/* ---- Operacje ---- */

let onLocalChange = () => {}
export function setLocalChangeListener(fn: () => void) {
  onLocalChange = fn
}

export const allRecords = async () => [...records.values()]

/** Poprzednie wersje rekordów; undefined oznacza, że rekordu nie było. */
export type Snapshot = { id: string; before: AppRecord | undefined; after: AppRecord }[]

export async function save(drafts: Draft[]): Promise<Snapshot> {
  if (!drafts.length) return []
  refresh()
  const snapshot: Snapshot = drafts.map((d) => {
    const before = records.get(d.id)
    // Zmiana jest zawsze późniejsza od poprzedniej, nawet gdy zegary telefonów się różnią.
    const updatedAt = Math.max(Date.now(), (before?.updatedAt ?? 0) + 1)
    const after = { ...d, deleted: d.deleted ?? false, deviceId, updatedAt } as AppRecord
    records.set(d.id, after)
    return { id: d.id, before, after }
  })
  await persist(snapshot.map((s) => s.after))
  onLocalChange()
  return snapshot
}

export const undo = (s: Snapshot) => save(s.map(({ before, after }) => before ?? { ...after, deleted: true }))

/** Wczytuje zmiany z pliku i zwraca pełny stan oraz informację, czy trzeba go odesłać. */
export async function mergeRemote(remote: AppRecord[]) {
  const news = remote.filter((r) => {
    const own = records.get(r.id)
    return !own || isNewer(r, own)
  })
  if (news.length) {
    absorb(news)
    await persist(news)
  }
  const all = [...records.values()]
  return { records: all, needsUpload: hasNews(all, remote) }
}

/** Dołącza kopię zapasową. Nowsze zmiany z tego telefonu zostają. */
export async function importRecords(incoming: AppRecord[]) {
  await mergeRemote(incoming)
  onLocalChange()
}
