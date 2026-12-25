import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { getRecords, save, subscribe, undo, type Snapshot } from './db'
import { buildData, suggest, type Data } from './logic/data'
import { today } from './logic/dates'
import { conversionFor, parseNumber } from './logic/units'
import type { Draft, Product, Unit } from './model'

/* Nawigacja w adresie (#/dania/…), żeby działał przycisk Wstecz w telefonie. */
export const go = (path: string) => {
  location.hash = '/' + path
}
export const back = (path: string) => (history.length > 1 ? history.back() : go(path))
export function useRoute(): string[] {
  const hash = useSyncExternalStore(
    (l) => (window.addEventListener('hashchange', l), () => window.removeEventListener('hashchange', l)),
    () => location.hash,
  )
  return hash.startsWith('#/') ? hash.slice(2).split('/').filter(Boolean) : []
}

export function useData(): Data | null {
  const records = useSyncExternalStore(subscribe, getRecords)
  const [now, setNow] = useState(today)
  useEffect(() => {
    const refresh = () => setNow(today())
    document.addEventListener('visibilitychange', refresh)
    const t = setInterval(refresh, 60_000)
    return () => (document.removeEventListener('visibilitychange', refresh), clearInterval(t))
  }, [])
  return records ? buildData(records, now) : null
}

/* Komunikat z cofnięciem ostatniej zmiany. */
interface Message {
  text: string
  snapshot: Snapshot | null
}
let message: Message | null = null
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
function show(m: Message | null) {
  message = m
  clearTimeout(timer)
  if (m) timer = setTimeout(() => show(null), 10_000)
  listeners.forEach((l) => l())
}
export const dismiss = () => show(null)
export const notify = (text: string) => show({ text, snapshot: null })
export async function commit(text: string, drafts: Draft[]) {
  const snapshot = await save(drafts)
  show({ text, snapshot })
}
export function Toast() {
  const m = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => message,
  )
  return (
    <div className="toastArea" role="status">
      {m && (
        <div className="toast">
          <span>{m.text}</span>
          {m.snapshot && m.snapshot.length > 0 && (
            <button onClick={() => (show(null), void undo(m.snapshot!))}>Cofnij</button>
          )}
        </div>
      )}
    </div>
  )
}

export const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
)
export const ICONS = {
  pencil: 'M5 19l1-4L16 5l3 3L9 18z',
  close: 'M6 6l12 12M18 6L6 18',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M6 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
}
export const IconButton = ({ icon, label, onClick, disabled }: { icon: keyof typeof ICONS; label: string; onClick: () => void; disabled?: boolean }) => (
  <button type="button" className="icon" aria-label={label} onClick={onClick} disabled={disabled}>
    <Icon d={ICONS[icon]} />
  </button>
)

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="field">
    <span>{label}</span>
    {children}
    {hint && <small>{hint}</small>}
  </label>
)

/** Pole nazwy produktu z podpowiedziami z własnej bazy. */
export function ProductInput(props: {
  products: Product[]
  value: string
  onChange: (name: string) => void
  label: string
  placeholder?: string
  id?: string
}) {
  const [open, setOpen] = useState(false)
  const list = open ? suggest(props.products, props.value).filter((p) => p.name !== props.value) : []
  return (
    <div className="combo" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <input
        id={props.id}
        aria-label={props.label}
        placeholder={props.placeholder}
        value={props.value}
        autoComplete="off"
        onChange={(e) => (props.onChange(e.target.value), setOpen(true))}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      />
      {list.length > 0 && (
        <div className="suggestions" aria-label="Podpowiedzi">
          {list.map((p) => (
            <button type="button" key={p.id} onClick={() => (props.onChange(p.name), setOpen(false))}>
              {p.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Otwarty formularz w wierszu przewija na środek, żeby nie chował się pod paskiem i komunikatem. */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    dismiss()
    ref.current?.scrollIntoView({ block: 'center' })
  }, [])
  return ref
}

/** Pyta o przelicznik, gdy produkt jest liczony w innej jednostce niż wybrana. */
export function ConversionField({ product, unit, value, onChange, note }: { product: Product | undefined; unit: Unit; value: string; onChange: (v: string) => void; note: string }) {
  const c = product && product.tracking === 'ilosc' ? conversionFor(product, unit) : null
  if (!c) return null
  return (
    <Field label={`${product!.name}: ${c.question.charAt(0).toLowerCase()}${c.question.slice(1)}`} hint={note}>
      <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  )
}

/** Produkt z dopisanym przelicznikiem albo ten sam, gdy nie podano liczby. */
export function withConversion(p: Product, unit: Unit, text: string): Product {
  const c = p.tracking === 'ilosc' ? conversionFor(p, unit) : null
  const n = parseNumber(text)
  return c && n ? { ...p, [c.field]: n } : p
}
