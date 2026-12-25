import Dexie, { type EntityTable } from 'dexie'
import { hasNews, isNewer } from './sync/merge'
import { guessSection, type AppRecord, type ShoppingItem } from './model'

// Wszystkie strony na <konto>.github.io dzielą jedną pamięć przeglądarki,
// dlatego baza i klucze mają własny przedrostek.
const db = new Dexie('co-na-obiad') as Dexie & { records: EntityTable<AppRecord, 'id'> }
db.version(1).stores({ records: 'id, type' })

function uuid(): string {
  return crypto.randomUUID()
}

function loadDeviceId(): string {
  const key = 'cno.device'
  const id = localStorage.getItem(key) ?? uuid()
  localStorage.setItem(key, id)
  return id
}
export const deviceId = loadDeviceId()

let onLocalChange = () => {}
export function setLocalChangeListener(fn: () => void) {
  onLocalChange = fn
}

export const allRecords = () => db.records.toArray()

export async function addItem(name: string, quantity: string) {
  const now = Date.now()
  await db.records.add({
    id: uuid(),
    type: 'zakup',
    name,
    quantity,
    section: guessSection(name),
    done: false,
    createdAt: now,
    updatedAt: now,
    deviceId,
    deleted: false,
  })
  onLocalChange()
}

export async function changeItems(
  ids: string[],
  patch: Partial<Pick<ShoppingItem, 'name' | 'quantity' | 'section' | 'done' | 'deleted'>>,
) {
  await db.transaction('rw', db.records, async () => {
    for (const id of ids) {
      const r = await db.records.get(id)
      // Zmiana jest zawsze późniejsza od poprzedniej, nawet gdy zegary telefonów się różnią.
      if (r) await db.records.put({ ...r, ...patch, deviceId, updatedAt: Math.max(Date.now(), r.updatedAt + 1) })
    }
  })
  onLocalChange()
}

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
