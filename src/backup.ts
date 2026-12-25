import { allRecords } from './db'
import { today } from './logic/dates'
import { serialize } from './sync/merge'

export const BACKUP_KEY = 'cno.backup'

/** Zapisuje wszystkie dane do pliku i zwraca czas wykonania kopii. */
export async function downloadBackup(): Promise<number> {
  const file = new File([serialize(await allRecords())], `co-na-obiad-${today()}.json`, { type: 'application/json' })
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  const now = Date.now()
  localStorage.setItem(BACKUP_KEY, String(now))
  return now
}
