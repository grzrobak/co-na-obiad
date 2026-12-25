import Dexie, { type EntityTable } from 'dexie'
import { hasNews, isNewer } from './sync/merge'
import type { AppRecord, Draft } from './model'

// Wszystkie strony na <konto>.github.io dzielą jedną pamięć przeglądarki,
// dlatego baza i klucze mają własny przedrostek.
const db = new Dexie('co-na-obiad') as Dexie & { records: EntityTable<AppRecord, 'id'> }
db.version(1).stores({ records: 'id, type' })

function loadDeviceId(): string {
  const key = 'cno.device'
  const id = localStorage.getItem(key) ?? crypto.randomUUID()
  localStorage.setItem(key, id)
  return id
}
export const deviceId = loadDeviceId()

let onLocalChange = () => {}
export function setLocalChangeListener(fn: () => void) {
  onLocalChange = fn
}

export const allRecords = () => db.records.toArray()

/** Poprzednie wersje rekordów; undefined oznacza, że rekordu nie było. */
export type Snapshot = { id: string; before: AppRecord | undefined; after: AppRecord }[]

/** Zapisuje rekordy razem: albo wszystkie, albo żaden. */
export async function save(drafts: Draft[]): Promise<Snapshot> {
  if (!drafts.length) return []
  const snapshot = await db.transaction('rw', db.records, async () => {
    const out: Snapshot = []
    for (const d of drafts) {
      const before = await db.records.get(d.id)
      // Zmiana jest zawsze późniejsza od poprzedniej, nawet gdy zegary telefonów się różnią.
      const updatedAt = Math.max(Date.now(), (before?.updatedAt ?? 0) + 1)
      const after = { ...d, deleted: d.deleted ?? false, deviceId, updatedAt } as AppRecord
      await db.records.put(after)
      out.push({ id: d.id, before, after })
    }
    return out
  })
  onLocalChange()
  return snapshot
}

export const undo = (s: Snapshot) => save(s.map(({ before, after }) => before ?? { ...after, deleted: true }))

/** Wczytuje zmiany z pliku i zwraca pełny stan oraz informację, czy trzeba go odesłać. */
export async function mergeRemote(remote: AppRecord[]) {
  return db.transaction('rw', db.records, async () => {
    for (const r of remote) {
      const local = await db.records.get(r.id)
      if (!local || isNewer(r, local)) await db.records.put(r)
    }
    const records = await db.records.toArray()
    return { records, needsUpload: hasNews(records, remote) }
  })
}

/** Dołącza kopię zapasową. Nowsze zmiany z tego telefonu zostają. */
export async function importRecords(records: AppRecord[]) {
  await mergeRemote(records)
  onLocalChange()
}
