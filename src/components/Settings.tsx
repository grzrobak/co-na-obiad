import { useRef, useState } from 'react'
import { allRecords, importRecords, save } from '../db'
import { diagnose, install, useInstall } from '../install'
import { type Data } from '../logic/data'
import { parse, serialize } from '../sync/merge'
import { IconButton, notify, Servings } from '../ui'

const BACKUP_KEY = 'cno.backup'

export function Settings({ d }: { d: Data }) {
  const { settings } = d
  const fileInput = useRef<HTMLInputElement>(null)
  const [last, setLast] = useState(() => Number(localStorage.getItem(BACKUP_KEY)) || null)
  const [error, setError] = useState('')
  const old = d.dishes.length > 0 && (!last || Date.now() - last > 30 * 86_400_000)

  const moveSection = (i: number, by: number) => {
    const sections = [...settings.sections]
    ;[sections[i], sections[i + by]] = [sections[i + by], sections[i]]
    void save([{ ...settings, sections }])
  }

  async function exportFile() {
    setError('')
    const file = new File([serialize(await allRecords())], `co-na-obiad-${d.today}.json`, { type: 'application/json' })
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    const now = Date.now()
    localStorage.setItem(BACKUP_KEY, String(now))
    setLast(now)
  }

  async function importFile(file: File) {
    setError('')
    try {
      await importRecords(parse(await file.text()))
      notify('Wczytano kopię zapasową.')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="panel">
      <h2>Domyślna liczba porcji</h2>
      <Servings value={settings.servings} onChange={(servings) => void save([{ ...settings, servings }])} />

      <h2>Kopia zapasowa</h2>
      <p>Wszystkie dane są tylko w tym telefonie. Kopia pozwala je odzyskać lub przenieść na inny telefon.</p>
      <p className={old ? 'warn' : 'muted'}>{last ? `Ostatnia kopia: ${new Date(last).toLocaleDateString('pl')}` : 'Nie masz jeszcze kopii.'}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="primary" onClick={() => void exportFile()}>Zapisz kopię do pliku</button>
        <button onClick={() => fileInput.current?.click()}>Wczytaj kopię</button>
      </div>
      <input ref={fileInput} type="file" accept=".json,application/json" hidden aria-label="Plik kopii" onChange={(e) => {
        const f = e.target.files?.[0]
        if (f) void importFile(f)
        e.target.value = ''
      }} />
      <p className="muted">Wczytanie dołącza dane z pliku. Nowsze zmiany z tego telefonu zostają.</p>

      <InstallSection />

      <h2>Kolejność działów w sklepie</h2>
      <ul>
        {settings.sections.map((s, i) => (
          <li key={s} className="plain">
            <span className="name">{s}</span>
            <IconButton icon="up" label={`Wyżej: ${s}`} disabled={i === 0} onClick={() => moveSection(i, -1)} />
            <IconButton icon="down" label={`Niżej: ${s}`} disabled={i === settings.sections.length - 1} onClick={() => moveSection(i, 1)} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function InstallSection() {
  const state = useInstall()
  const [result, setResult] = useState('')
  const [report, setReport] = useState('')
  return (
    <>
      <h2>Aplikacja na telefonie</h2>
      {state === 'aplikacja' && <p>Korzystasz z zainstalowanej aplikacji.</p>}
      {state === 'zainstalowana' && <p>Zainstalowano. Otwórz „Co na obiad” z listy aplikacji.</p>}
      {state === 'gotowa' && <button className="primary" onClick={async () => setResult(await install())}>Zainstaluj aplikację</button>}
      {state === 'niedostepna' && <p>Przeglądarka nie zgłosiła teraz możliwości instalacji. Użyj jej menu albo sprawdź szczegóły.</p>}
      {result && <p role="status">{result}</p>}
      {state !== 'aplikacja' && (
        <div className="row spaced">
          <button onClick={async () => setReport(await diagnose())}>Sprawdź instalację</button>
          {report && <button onClick={() => void navigator.clipboard.writeText(report).then(() => notify('Skopiowano.'), () => notify('Nie udało się skopiować.'))}>Kopiuj wynik</button>}
        </div>
      )}
      {report && <pre className="card report">{report}</pre>}
    </>
  )
}
