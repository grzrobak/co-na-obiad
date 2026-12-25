/** Logowanie Google, okno wyboru pliku i zapis na Dysku. Bez własnego serwera. */

const env = import.meta.env
export const CLIENT_ID: string = env.VITE_GOOGLE_CLIENT_ID ?? ''
const API_KEY: string = env.VITE_GOOGLE_API_KEY ?? ''
// Numer projektu Google Cloud to początek identyfikatora klienta.
const APP_ID = CLIENT_ID.split('-')[0]

// Aplikacja widzi tylko pliki, które utworzyła albo które użytkownik jej wskazał.
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const FILE_NAME = 'Co na obiad - wspólne dane.json'
const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const TOKEN_KEY = 'cno.token'

declare const google: any
declare const gapi: any

export class AuthError extends Error {}

const scripts = new Map<string, Promise<void>>()
function loadScript(src: string): Promise<void> {
  let p = scripts.get(src)
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement('script')
      s.src = src
      s.onload = () => resolve()
      s.onerror = () => {
        scripts.delete(src)
        s.remove()
        reject(new Error('Nie udało się połączyć z Google. Sprawdź internet.'))
      }
      document.head.append(s)
    })
    scripts.set(src, p)
  }
  return p
}

/** Ładowane z wyprzedzeniem, bo okno logowania musi się otworzyć od razu po dotknięciu. */
export const loadLogin = () => loadScript('https://accounts.google.com/gsi/client')

export function hasToken(): boolean {
  return readToken() !== null
}

function readToken(): string | null {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null')
    return t && t.expires > Date.now() ? t.value : null
  } catch {
    return null
  }
}

export function forgetToken() {
  localStorage.removeItem(TOKEN_KEY)
}

export async function login(emailHint: string | null): Promise<void> {
  await loadLogin()
  await new Promise<void>((resolve, reject) => {
    google.accounts.oauth2
      .initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPE,
        login_hint: emailHint ?? undefined,
        callback: (r: any) => {
          if (r.error) return reject(new Error('Google nie przyznał dostępu.'))
          if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) {
            return reject(new Error('Bez zgody na dostęp do pliku lista nie może być wspólna.'))
          }
          const expires = Date.now() + (Number(r.expires_in) - 60) * 1000
          localStorage.setItem(TOKEN_KEY, JSON.stringify({ value: r.access_token, expires }))
          resolve()
        },
        error_callback: (e: any) =>
          reject(
            new Error(
              e?.type === 'popup_failed_to_open'
                ? 'Przeglądarka zablokowała okno logowania. Zezwól na wyskakujące okna.'
                : 'Logowanie zostało przerwane.',
            ),
          ),
      })
      .requestAccessToken({ prompt: '' })
  })
}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  const token = readToken()
  if (!token) throw new AuthError('Zaloguj się ponownie.')
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  const res = await fetch(url, { ...init, headers, cache: 'no-store' })
  if (res.ok) return res
  if (res.status === 401) {
    forgetToken()
    throw new AuthError('Zaloguj się ponownie.')
  }
  if (res.status === 404) throw new Error('Nie ma dostępu do wspólnego pliku. Wskaż go ponownie.')
  if (res.status === 403) throw new Error('Google odmówił dostępu (403). Sprawdź, czy plik jest udostępniony do edycji.')
  throw new Error(`Google Drive zgłosił błąd ${res.status}.`)
}

export interface DriveFile {
  id: string
  name: string
}

export async function myEmail(): Promise<string> {
  const r = await (await call(`${API}/about?fields=user(emailAddress)`)).json()
  return r.user.emailAddress
}

/** Pliki aplikacji, do których to konto ma już dostęp (np. po zmianie telefonu). */
export async function findFiles(): Promise<DriveFile[]> {
  const q = new URLSearchParams({ q: 'trashed=false', orderBy: 'modifiedTime desc', fields: 'files(id,name,mimeType)' })
  const r = await (await call(`${API}/files?${q}`)).json()
  return r.files.filter((f: any) => f.mimeType === 'application/json')
}

export async function createFile(content: string): Promise<DriveFile> {
  const boundary = 'cno' + crypto.randomUUID()
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify({ name: FILE_NAME, mimeType: 'application/json' }),
    `--${boundary}`,
    'Content-Type: application/json',
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n')
  const res = await call(`${UPLOAD}/files?uploadType=multipart&fields=id,name`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })
  return res.json()
}

export async function readFile(id: string): Promise<string> {
  return (await call(`${API}/files/${encodeURIComponent(id)}?alt=media`)).text()
}

export async function writeFile(id: string, content: string): Promise<void> {
  await call(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&fields=id`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: content,
  })
}

/** Okno Google, w którym druga osoba wskazuje udostępniony jej plik. */
export async function pickFile(fileId: string | null): Promise<DriveFile | null> {
  await loadScript('https://apis.google.com/js/api.js')
  await new Promise<void>((resolve, reject) =>
    gapi.load('picker', { callback: resolve, onerror: () => reject(new Error('Nie udało się otworzyć okna wyboru pliku.')) }),
  )
  return new Promise((resolve) => {
    const P = google.picker
    const view = new P.DocsView(P.ViewId.DOCS).setMode(P.DocsViewMode.LIST)
    if (fileId) view.setFileIds(fileId)
    else view.setMimeTypes('application/json').setOwnedByMe(false)
    const builder = new P.PickerBuilder()
      .addView(view)
      .setAppId(APP_ID)
      .setOAuthToken(readToken())
      .setLocale('pl')
      .setTitle('Wskaż plik udostępniony przez domownika')
      .setCallback((d: any) => {
        if (d.action === P.Action.PICKED) resolve({ id: d.docs[0].id, name: d.docs[0].name })
        if (d.action === P.Action.CANCEL) resolve(null)
      })
    if (API_KEY) builder.setDeveloperKey(API_KEY)
    builder.build().setVisible(true)
  })
}
