import { expect, test, type Browser, type Page } from '@playwright/test'

/** Udawany Dysk Google: jeden wspólny plik, jak na serwerze Google. */
class FakeDrive {
  files = new Map<string, string>()
  writes = 0
  expired = false
}

const FILE = 'plik-wspolny-0001'

async function phone(browser: Browser, drive: FakeDrive, email: string, path = '#/zakupy') {
  // Service worker przejmuje zapytania, więc tu jest wyłączony; offline ma osobny test.
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  await context.route('https://accounts.google.com/gsi/client', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `window.google = window.google || {}; google.accounts = { oauth2: {
        hasGrantedAllScopes: () => true,
        initTokenClient: (o) => ({ requestAccessToken: () => setTimeout(() => o.callback({ access_token: 't', expires_in: 3600 }), 10) }) } }`,
    }),
  )
  await context.route('https://apis.google.com/js/api.js', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `window.gapi = { load: (_, o) => {
        class View { setMode() { return this } setFileIds(id) { this.id = id; return this } setMimeTypes() { return this } setOwnedByMe() { return this } }
        class PickerBuilder { addView(v) { this.v = v; return this } setAppId() { return this } setOAuthToken() { return this } setLocale() { return this }
          setTitle() { return this } setDeveloperKey() { return this } setCallback(f) { this.f = f; return this }
          build() { return { setVisible: () => this.f({ action: 'picked', docs: [{ id: this.v.id || '${FILE}', name: 'wspólne' }] }) } } }
        google.picker = { DocsView: View, PickerBuilder, ViewId: {}, DocsViewMode: {}, Action: { PICKED: 'picked', CANCEL: 'cancel' } }; o.callback() } }`,
    }),
  )
  await context.route('https://www.googleapis.com/**', async (r) => {
    const req = r.request()
    const url = new URL(req.url())
    const json = (body: unknown, status = 200) => r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) })
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors })
    if (drive.expired) return json({}, 401)
    if (url.pathname.endsWith('/about')) return json({ user: { emailAddress: email } })
    if (req.method() === 'POST') {
      drive.files.set(FILE, req.postData()!.split('\r\n')[7])
      return json({ id: FILE, name: 'wspólne' })
    }
    if (url.pathname === '/drive/v3/files') return json({ files: [] })
    const id = url.pathname.split('/').pop()!
    if (!drive.files.has(id)) return json({}, 404)
    if (req.method() === 'PATCH') {
      drive.files.set(id, req.postData()!)
      drive.writes++
      return json({ id })
    }
    return r.fulfill({ headers: cors, body: drive.files.get(id)! })
  })
  const page = await context.newPage()
  await page.goto('./' + path)
  return page
}

const add = async (p: Page, name: string, qty = '') => {
  await p.getByLabel('Produkt', { exact: true }).fill(name)
  const [amount, unit] = qty.split(' ')
  if (amount) {
    await p.getByLabel('Ilość', { exact: true }).fill(amount)
    await p.getByLabel('Jednostka', { exact: true }).selectOption(unit)
  }
  await p.getByRole('button', { name: 'Dodaj' }).click()
  await expect(p.getByRole('checkbox', { name })).toBeVisible()
}
const syncNow = (p: Page) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
const status = (p: Page) => p.locator('.badge')

async function pair(browser: Browser) {
  const drive = new FakeDrive()
  const wife = await phone(browser, drive, 'zona@example.com')
  await add(wife, 'Makaron', '1 opak.')
  await wife.getByRole('button', { name: 'Udostępnij' }).click()
  await wife.getByRole('button', { name: 'Utwórz wspólną listę' }).click()
  await expect(status(wife)).toHaveText('Aktualne')
  await wife.getByRole('button', { name: 'Zakupy', exact: true }).click()

  const husband = await phone(browser, drive, 'maz@example.com', `#plik=${FILE}`)
  await husband.getByRole('button', { name: 'Dołącz do listy' }).click()
  await expect(status(husband)).toHaveText('Aktualne')
  await husband.getByRole('button', { name: 'Zakupy', exact: true }).click()
  await expect(husband.getByRole('checkbox', { name: 'Makaron' })).toBeVisible()
  return { drive, wife, husband }
}

test('żona dodaje, mąż odhacza, oboje widzą to samo', async ({ browser }) => {
  const { wife, husband } = await pair(browser)
  await add(wife, 'Cebula', '2 szt.')
  await expect(status(wife)).toHaveText('Aktualne')
  await syncNow(husband)
  await husband.getByRole('checkbox', { name: 'Cebula' }).click()
  await expect(husband.getByText('W koszyku: 1 z 2')).toBeVisible()
  await expect(status(husband)).toHaveText('Aktualne')
  await syncNow(wife)
  await expect(wife.getByRole('checkbox', { name: 'Cebula' })).toBeChecked()
})

test('zmiany bez zasięgu czekają i łączą się po powrocie', async ({ browser }) => {
  const { wife, husband } = await pair(browser)
  await husband.context().setOffline(true)
  await husband.getByRole('checkbox', { name: 'Makaron' }).click()
  await expect(status(husband)).toHaveText('Zmiany czekają')
  await add(wife, 'Passata')
  await expect(status(wife)).toHaveText('Aktualne')
  await husband.context().setOffline(false)
  await expect(husband.getByRole('checkbox', { name: 'Passata' })).toBeVisible()
  await expect(status(husband)).toHaveText('Aktualne')
  await syncNow(wife)
  await expect(wife.getByRole('checkbox', { name: 'Makaron' })).toBeChecked()
})

test('zmiana nadpisana przez drugi telefon wraca sama', async ({ browser }) => {
  const { drive, wife } = await pair(browser)
  const before = drive.files.get(FILE)!
  await add(wife, 'Śmietana')
  await expect(status(wife)).toHaveText('Aktualne')
  await expect.poll(() => drive.files.get(FILE)).toContain('Śmietana')
  drive.files.set(FILE, before) // drugi telefon zapisał w tej samej chwili starszą wersję
  await expect.poll(() => drive.files.get(FILE), { timeout: 12_000 }).toContain('Śmietana')
})

test('po wygaśnięciu dostępu wystarczy jedno dotknięcie', async ({ browser }) => {
  const { drive, husband } = await pair(browser)
  drive.expired = true
  await husband.getByRole('checkbox', { name: 'Makaron' }).click()
  await expect(status(husband)).toHaveText('Połącz z Google')
  drive.expired = false
  await status(husband).click()
  await expect(status(husband)).toHaveText('Aktualne')
  expect(drive.files.get(FILE)).toContain('"done":true')
})

test('uszkodzonego pliku aplikacja nie nadpisuje', async ({ browser }) => {
  const { drive, wife } = await pair(browser)
  await wife.waitForTimeout(8000) // koniec ponownych sprawdzeń
  drive.files.set(FILE, '{uszkodzony')
  await add(wife, 'Sól')
  await expect(status(wife)).toHaveText('Problem')
  expect(drive.files.get(FILE)).toBe('{uszkodzony')
})

test('edycja, usunięcie i cofnięcie', async ({ browser }) => {
  const page = await phone(browser, new FakeDrive(), 'x@example.com')
  await add(page, 'Ser')
  await page.getByRole('button', { name: 'Zmień: Ser' }).click()
  await page.getByLabel('Ilość produktu').fill('200')
  await page.getByLabel('Jednostka produktu').selectOption('g')
  await page.getByRole('button', { name: 'Zapisz' }).click()
  await expect(page.getByText('200 g')).toBeVisible()
  await page.getByRole('button', { name: 'Zmień: Ser' }).click()
  await page.getByRole('button', { name: 'Usuń', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Ser' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Cofnij' }).click()
  await expect(page.getByRole('checkbox', { name: 'Ser' })).toBeVisible()
})

test('aplikacja otwiera się bez internetu i pamięta listę', async ({ page, context }) => {
  await page.goto('./#/zakupy')
  await add(page, 'Ryż')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('checkbox', { name: 'Ryż' })).toBeVisible()
})
