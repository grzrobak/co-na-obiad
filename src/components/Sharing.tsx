import { useState } from 'react'
import { createShared, disconnect, inviteLink, joinShared, reconnect, sync, useSync } from '../sync/sync'

export function Sharing() {
  const s = useSync()
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true)
    await fn()
    setBusy(false)
  }
  const error = s.message && (
    <p className="error" role="alert">
      {s.message}
    </p>
  )

  if (s.status === 'niedostepna') {
    return (
      <div className="panel">
        <p>Lista działa na tym telefonie, także bez internetu.</p>
        <p className="muted">
          Wspólna lista ruszy po dodaniu identyfikatora Google do repozytorium. Instrukcja jest w pliku README.
        </p>
      </div>
    )
  }

  if (!s.file) {
    return (
      <div className="panel">
        {error}
        {s.invite ? (
          <>
            <p>Masz zaproszenie do wspólnej listy. Zaloguj się kontem Google, któremu ją udostępniono, i zaznacz plik.</p>
            <button className="primary" disabled={busy} onClick={run(joinShared)}>
              Dołącz do listy
            </button>
          </>
        ) : (
          <>
            <h2>Zaczynasz pierwszy raz?</h2>
            <p>Aplikacja utworzy na Twoim Dysku Google jeden plik. Potem udostępnisz go domownikom.</p>
            <button className="primary" disabled={busy} onClick={run(createShared)}>
              Utwórz wspólną listę
            </button>
            <h2>Ktoś już udostępnił Ci listę?</h2>
            <p>Zaloguj się i wskaż plik „Co na obiad - wspólne dane”.</p>
            <button disabled={busy} onClick={run(joinShared)}>
              Wybierz udostępniony plik
            </button>
          </>
        )}
        <p className="muted">
          Aplikacja widzi na Dysku tylko ten jeden plik. To, co jest teraz na liście w tym telefonie, dołączy do wspólnej.
        </p>
      </div>
    )
  }

  const link = inviteLink(s.file.id)
  return (
    <div className="panel">
      {error}
      <dl>
        <dt>Plik</dt>
        <dd>{s.file.name}</dd>
        <dt>Konto</dt>
        <dd>{s.email}</dd>
        <dt>Ostatnia wymiana</dt>
        <dd>{s.lastSync ? new Date(s.lastSync).toLocaleTimeString('pl') : 'jeszcze nie było'}</dd>
      </dl>
      <button disabled={busy} onClick={run(s.status === 'zaloguj' ? reconnect : sync)}>
        {s.status === 'zaloguj' ? 'Połącz z Google' : 'Synchronizuj teraz'}
      </button>

      <h2>Zaproś domownika</h2>
      <ol>
        <li>
          <a href={`https://drive.google.com/file/d/${s.file.id}/view`} target="_blank" rel="noreferrer">
            Otwórz plik na Dysku
          </a>{' '}
          i udostępnij go na konto Google tej osoby z rolą „Edytujący”.
        </li>
        <li>Wyślij jej link do aplikacji.</li>
      </ol>
      <button
        onClick={async () => {
          try {
            if (navigator.share) await navigator.share({ title: 'Co na obiad', url: link })
            else {
              await navigator.clipboard.writeText(link)
              setCopied(true)
            }
          } catch {
            /* zamknięte okno udostępniania */
          }
        }}
      >
        {copied ? 'Skopiowano link' : 'Wyślij link'}
      </button>

      <h2>Odłączenie</h2>
      <p>Lista zostanie w tym telefonie, a plik na Dysku.</p>
      <button className="danger" onClick={disconnect}>
        Odłącz ten telefon
      </button>
    </div>
  )
}
