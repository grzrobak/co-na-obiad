import { reconnect, useSync } from '../sync/sync'

export function SyncBadge({ open }: { open: () => void }) {
  const { status, pending } = useSync()
  const label = {
    niedostepna: 'Tylko ten telefon',
    niepolaczona: 'Udostępnij',
    zaloguj: 'Połącz z Google',
    trwa: 'Łączę…',
    aktualne: pending ? 'Wysyłam…' : 'Aktualne',
    czeka: pending ? 'Zmiany czekają' : 'Bez internetu',
    blad: 'Problem',
  }[status]
  return (
    <button className="badge" data-status={status} onClick={() => (status === 'zaloguj' ? void reconnect() : open())}>
      <span className="dot" aria-hidden="true" />
      <span aria-live="polite">{label}</span>
    </button>
  )
}
