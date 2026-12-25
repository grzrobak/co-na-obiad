import { Component, useEffect, useState, type ReactNode } from 'react'
import { downloadBackup } from '../backup'

/** Komunikat zamiast pustego ekranu. Pozwala uratować dane nawet, gdy ekran nie działa. */
function Failure({ title, detail }: { title: string; detail: string }) {
  const [note, setNote] = useState('')
  return (
    <div className="failure" role="alert">
      <h2>{title}</h2>
      <p>Twoje dane nie zostały usunięte. Otwórz aplikację ponownie, a jeśli to nie pomoże, zapisz kopię i prześlij treść błędu.</p>
      <div className="row">
        <button className="primary" onClick={() => location.reload()}>Otwórz ponownie</button>
        <button onClick={() => void downloadBackup().then(() => setNote('Zapisano kopię.'), (e) => setNote(`Nie udało się zapisać kopii: ${(e as Error).message}`))}>
          Zapisz kopię danych
        </button>
      </div>
      {note && <p>{note}</p>}
      <p className="muted">Błąd: {detail} (wersja {__BUILD__})</p>
    </div>
  )
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e : new Error(String(e)) }
  }
  render() {
    const { error } = this.state
    return error ? <Failure title="Coś poszło nie tak" detail={error.message || error.name} /> : this.props.children
  }
}

/** Czekanie na bazę danych; po 8 sekundach mówi, że coś jest nie tak. */
export function Loading() {
  const [late, setLate] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setLate(true), 8000)
    return () => clearTimeout(t)
  }, [])
  return late ? <Failure title="Nie mogę odczytać danych" detail="baza danych w telefonie nie odpowiada" /> : <p className="empty">Wczytuję…</p>
}
