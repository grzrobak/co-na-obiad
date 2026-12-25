import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const tab = (p: Page, name: string) => p.locator('nav').getByRole('button', { name }).click()
const checkbox = (p: Page, name: string) => p.getByRole('checkbox', { name })

async function planFirstDay(p: Page, dish: string) {
  await tab(p, 'Plan')
  await p.getByRole('button', { name: '+ Dodaj obiad' }).first().click()
  await p.getByRole('button', { name: dish }).click()
  await expect(p.getByRole('button', { name: dish, exact: true })).toBeVisible()
}

test('od dania do zapasów i z powrotem', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('./')
  await page.getByRole('button', { name: 'Dodaj dania' }).click()

  // własne danie: nowy składnik liczony i przyprawa
  await page.getByRole('button', { name: 'Dodaj danie' }).click()
  await page.getByLabel('Nazwa').fill('Makaron z serem')
  await page.getByLabel('Składnik 1').fill('Makaron')
  await page.getByLabel('Ilość 1').fill('400')
  await page.getByLabel('Składnik 2').fill('Sól')
  await page.getByRole('button', { name: 'Zapisz danie' }).click()
  await expect(page.getByRole('heading', { name: 'Makaron z serem' })).toBeVisible()
  await expect(page.getByText('do smaku', { exact: true })).toBeVisible()

  // zapas 100 g zmniejsza zakupy do 300 g
  await tab(page, 'Zapasy')
  await page.getByLabel('Produkt', { exact: true }).fill('makaron')
  await page.getByLabel('Ilość', { exact: true }).fill('10')
  await page.getByLabel('Jednostka').selectOption('dag')
  await page.getByRole('button', { name: 'Dodaj', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Zmień ilość: Makaron, 100 g' })).toBeVisible()

  await planFirstDay(page, 'Makaron z serem')
  await page.getByRole('button', { name: 'Zobacz listę zakupów' }).click()
  await expect(page.getByText('300 g')).toBeVisible()

  // kupiono więcej niż trzeba
  await checkbox(page, 'Makaron').click()
  await checkbox(page, 'Sól').click()
  await expect(page.getByText('Wszystko kupione.')).toBeVisible()
  await page.getByRole('button', { name: 'Zmień: Makaron' }).click()
  await page.getByLabel('Ilość produktu').fill('500')
  await page.getByRole('button', { name: 'Zapisz' }).click()
  await page.getByRole('button', { name: 'Zakończ zakupy' }).click()
  await expect(page.getByText('Masz w domu wszystko')).toBeVisible()

  // „Nie mam” zwraca produkt na listę, „Cofnij” przywraca zapas
  await page.getByText('Masz już w domu (2)').click()
  await page.getByRole('button', { name: 'Nie mam: Sól' }).click()
  await expect(checkbox(page, 'Sól')).toBeVisible()
  await page.getByRole('button', { name: 'Cofnij' }).click()
  await expect(checkbox(page, 'Sól')).toHaveCount(0)

  // ugotowane: 600 - 400 = 200, cofnięcie oddaje składniki
  await tab(page, 'Plan')
  await page.getByRole('button', { name: 'Ugotowane' }).click()
  await tab(page, 'Zapasy')
  await expect(page.getByRole('button', { name: 'Makaron, 200 g' })).toBeVisible()
  await tab(page, 'Plan')
  await page.getByRole('button', { name: 'Cofnij ugotowanie' }).click()
  await tab(page, 'Zapasy')
  await expect(page.getByRole('button', { name: 'Makaron, 600 g' })).toBeVisible()
  expect(errors).toEqual([])
})

test('przykładowe dania i zmiana okresu', async ({ page }) => {
  await page.goto('./#/dania')
  await page.getByRole('button', { name: 'Wstaw 9 przykładowych dań' }).click()
  await planFirstDay(page, 'Spaghetti bolognese')
  await expect(page.getByText(/porc/i)).toHaveCount(0)
  await tab(page, 'Zakupy')
  await expect(page.locator('li', { hasText: 'Mięso mielone' })).toContainText('1 opak. (500 g)')
  await tab(page, 'Plan')
  await page.getByRole('button', { name: 'Następny okres' }).click()
  await expect(page.getByRole('button', { name: 'Spaghetti bolognese' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Wcześniejszy okres' }).click()
  await expect(page.getByRole('button', { name: 'Spaghetti bolognese', exact: true })).toBeVisible()
})

test('podpowiedź łączy „cebule” z „Cebula”, a edycja dania zapisuje zmiany', async ({ page }) => {
  await page.goto('./#/dania')
  await page.getByRole('button', { name: 'Wstaw 9 przykładowych dań' }).click()
  await page.getByRole('button', { name: 'Zupa pomidorowa' }).click()
  await page.getByRole('button', { name: 'Zmień danie' }).click()
  await page.getByPlaceholder('Nowy składnik').last().pressSequentially('cebule')
  await page.getByRole('button', { name: 'Cebula', exact: true }).click()
  await page.getByLabel('Ilość 8').fill('2')
  await expect(page.getByLabel('Jednostka 8')).toHaveValue('szt.')
  await page.getByRole('button', { name: 'Zapisz danie' }).click()
  await expect(page.getByText('2 szt.')).toBeVisible()
})

test('kopia zapasowa odtwarza dane na nowym telefonie', async ({ browser, page }) => {
  await page.goto('./#/dania')
  await page.getByRole('button', { name: 'Wstaw 9 przykładowych dań' }).click()
  await expect(page.getByRole('button', { name: 'Leczo' })).toBeVisible()
  await page.getByRole('button', { name: 'Ustawienia' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Zapisz kopię do pliku' }).click()
  const path = await (await download).path()

  const other = await (await browser.newContext()).newPage()
  await other.goto('http://localhost:4173/co-na-obiad/#/ustawienia')
  await other.getByLabel('Plik kopii').setInputFiles({ name: 'zla.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(other.getByRole('alert')).toBeVisible()
  await other.getByLabel('Plik kopii').setInputFiles({ name: 'kopia.json', mimeType: 'application/json', buffer: readFileSync(path) })
  await expect(other.getByText('Wczytano kopię zapasową.')).toBeVisible()
  await tab(other, 'Dania')
  await expect(other.getByRole('button', { name: 'Leczo' })).toBeVisible()
})

test('losowanie obiadu na wybrany dzień', async ({ page }) => {
  await page.goto('./#/dania')
  await page.getByRole('button', { name: 'Wstaw 9 przykładowych dań' }).click()
  await tab(page, 'Plan')
  const day = page.getByRole('region').nth(1) // jutro
  await day.getByRole('button', { name: 'Wylosuj' }).click()
  await day.getByLabel('Co losować').selectOption('Zupa')
  const drawn = day.locator('.drawn')
  await expect(drawn).toHaveText(/^Zupa/)
  const first = await drawn.innerText()
  await day.getByRole('button', { name: 'Losuj inne' }).click()
  await expect(drawn).not.toHaveText(first)
  const second = await drawn.innerText()
  await day.getByRole('button', { name: 'Dodaj do planu' }).click()
  await expect(day.getByRole('button', { name: second, exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ugotowane' })).toHaveCount(1)
})

test('losowanie z pierwszeństwem dla dań z domowych zapasów', async ({ page }) => {
  await page.goto('./#/dania')
  await page.getByRole('button', { name: 'Wstaw 9 przykładowych dań' }).click()
  await tab(page, 'Zapasy')
  for (const [name, amount, unit] of [['Filet z łososia', '600', 'g'], ['Ryż', '300', 'g'], ['Brokuł', '1', 'szt.']]) {
    await page.getByLabel('Produkt', { exact: true }).fill(name)
    await page.getByLabel('Ilość', { exact: true }).fill(amount)
    await page.getByLabel('Jednostka').selectOption(unit)
    await page.getByRole('button', { name: 'Dodaj', exact: true }).click()
    await expect(page.getByRole('button', { name: `Zmień ilość: ${name}` })).toBeVisible()
  }
  await tab(page, 'Plan')
  await page.getByRole('button', { name: 'Wylosuj' }).first().click()
  await expect(page.getByText('Do kupienia:')).toHaveCount(0)
  await page.getByRole('switch', { name: 'Najpierw z tego, co mam w domu' }).click()
  await expect(page.locator('.drawn')).toHaveText('Łosoś z ryżem i brokułem')
  await expect(page.getByText('Do kupienia: Oliwa, Sól, Pieprz.')).toBeVisible()
  // ustawienie jest zapamiętane
  await page.reload()
  await page.getByRole('button', { name: 'Wylosuj' }).first().click()
  await expect(page.getByRole('switch')).toBeChecked()
  await page.screenshot({ path: 'test-results/draw-stock.png' })
})

test('diagnostyka instalacji widzi kompletny manifest i ikony', async ({ page }) => {
  await page.goto('./#/ustawienia')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.getByRole('button', { name: 'Sprawdź instalację' }).click()
  const report = page.locator('.report')
  await expect(report).toContainText('Manifest: 200')
  await expect(report).toContainText('icon-maskable-512.png: 200, 512x512')
  await expect(report).toContainText('Praca offline: aktywna')
})

test('da się zainstalować, nawet gdy coś usunie ze strony odnośnik do manifestu', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.route('**/co-na-obiad/', async (route) => {
    const res = await route.fetch()
    const html = await res.text()
    expect(html).toContain('rel="manifest"')
    await route.fulfill({ response: res, body: html.replace(/<link rel="manifest"[^>]*>/, '') })
  })
  await page.goto('http://localhost:4173/co-na-obiad/')
  await expect(page.locator('link[rel=manifest]')).toHaveCount(1)
  const cdp = await context.newCDPSession(page)
  await expect.poll(async () => (await cdp.send('Page.getAppManifest')).url).toContain('manifest.webmanifest')
  // Kontekst testowy działa jak incognito, więc jedyną dopuszczalną przeszkodą jest właśnie to.
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')).toEqual([])
})

test('odhaczona pozycja zostaje na miejscu z ptaszkiem i da się ją odznaczyć', async ({ page }) => {
  await page.goto('./#/dania')
  await page.getByRole('button', { name: 'Wstaw 9 przykładowych dań' }).click()
  await planFirstDay(page, 'Leczo')
  await tab(page, 'Zakupy')
  await page.getByLabel('Produkt', { exact: true }).fill('Koperek')
  await page.getByRole('button', { name: 'Dodaj', exact: true }).click()
  await expect(checkbox(page, 'Koperek')).toBeVisible()
  const names = () => page.locator('main section li .name').allInnerTexts()
  const before = await names()
  for (const name of ['Cukinia', 'Koperek']) {
    await checkbox(page, name).click()
    await expect(checkbox(page, name)).toBeChecked()
    expect(await names()).toEqual(before)
  }
  await expect(page.getByText(`W koszyku: 2 z ${before.length}`)).toBeVisible()
  await checkbox(page, 'Cukinia').click()
  await expect(checkbox(page, 'Cukinia')).not.toBeChecked()
  expect(await names()).toEqual(before)
  await page.getByRole('button', { name: 'Zakończ zakupy' }).click()
  await expect(checkbox(page, 'Koperek')).toHaveCount(0)
  await expect(checkbox(page, 'Cukinia')).toBeVisible()
})

test('dopisana pozycja: ilość z klawiaturą numeryczną, edycja na dole listy i usuwanie', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('./#/dania')
  await page.getByRole('button', { name: 'Wstaw 9 przykładowych dań' }).click()
  await planFirstDay(page, 'Leczo')
  await tab(page, 'Zakupy')
  const amount = page.getByLabel('Ilość', { exact: true })
  await expect(amount).toHaveAttribute('inputmode', 'decimal')
  const add = async (name: string, n: string) => {
    await page.getByLabel('Produkt', { exact: true }).fill(name)
    await amount.fill(n)
    await page.getByRole('button', { name: 'Dodaj', exact: true }).click()
  }
  await add('Papier', '2')
  await expect(page.locator('li', { hasText: 'Papier' })).toContainText('2 szt.')

  // Przycisk ma być naprawdę widoczny, a nie schowany pod paskiem lub komunikatem.
  await page.getByRole('button', { name: 'Zmień: Papier' }).click()
  const remove = page.getByRole('button', { name: 'Usuń', exact: true })
  const onTop = () => remove.evaluate((b) => {
    const r = b.getBoundingClientRect()
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b
  })
  await expect.poll(onTop).toBe(true)
  await remove.click()
  await expect(checkbox(page, 'Papier')).toHaveCount(0)

  // Produkt potrzebny też do obiadu: znika tylko dopisany, z wyjaśnieniem.
  await add('Cebula', '1')
  await expect(checkbox(page, 'Cebula')).toHaveCount(2)
  await page.getByRole('button', { name: 'Zmień: Cebula' }).click()
  await remove.click()
  await expect(checkbox(page, 'Cebula')).toHaveCount(1)
  await expect(page.getByText('Cebula zostaje do: Leczo.')).toBeVisible()
})

test('jednostki: wszystkie do wyboru, przelicznik i zmiana jednostki produktu', async ({ page }) => {
  await page.goto('./#/dania/nowe')
  // nowa cebula podpowiada sztuki, ale tu celowo zaczynamy od gramów, jak na drugim telefonie
  await page.getByLabel('Nazwa').fill('Zupa cebulowa')
  await page.getByLabel('Składnik 1').fill('Cebula')
  await expect(page.getByLabel('Jednostka 1')).toHaveValue('szt.')
  await page.getByLabel('Ilość 1').fill('300')
  await page.getByLabel('Jednostka 1').selectOption('g')
  await page.getByRole('button', { name: 'Zapisz danie' }).click()
  await expect(page.getByText('300 g')).toBeVisible()

  // drugie danie: cebula na sztuki mimo wagi w bazie
  await tab(page, 'Dania')
  await page.getByRole('button', { name: 'Nowe danie' }).click()
  await page.getByLabel('Nazwa').fill('Kotlety')
  await page.getByLabel('Składnik 1').fill('Cebula')
  await page.getByLabel('Ilość 1').fill('2')
  await expect(page.getByLabel('Jednostka 1').locator('option')).toHaveCount(10)
  await page.getByLabel('Jednostka 1').selectOption('szt.')
  await page.getByLabel(/ile g ma 1 sztuka/).fill('100')
  await page.getByLabel('Składnik 2').fill('Passata')
  await expect(page.getByLabel('Jednostka 2')).toHaveValue('opak.')
  await page.getByLabel('Ilość 2').fill('1')
  await page.getByRole('button', { name: 'Zapisz danie' }).click()
  await expect(page.getByText('2 szt.')).toBeVisible()

  await planFirstDay(page, 'Zupa cebulowa')
  await planFirstDay(page, 'Kotlety')
  await tab(page, 'Zakupy')
  const row = (name: string) => page.locator('main section li', { hasText: name })
  await expect(row('Cebula')).toContainText('500 g')
  await expect(row('Passata')).toContainText('1 opak.')

  // zapas 200 g, a potem zmiana produktu na sztuki
  await tab(page, 'Zapasy')
  await page.getByLabel('Produkt', { exact: true }).fill('Cebula')
  await page.getByLabel('Ilość', { exact: true }).fill('2')
  await page.getByLabel('Jednostka', { exact: true }).selectOption('szt.')
  await page.getByRole('button', { name: 'Dodaj', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Cebula, 200 g' })).toBeVisible()
  await page.getByRole('button', { name: 'Zmień produkt: Cebula' }).click()
  await page.getByLabel('Jednostka').selectOption('szt.')
  await page.getByRole('button', { name: 'Zapisz' }).click()
  await expect(page.getByRole('button', { name: 'Cebula, 2 szt.' })).toBeVisible()
  await tab(page, 'Zakupy')
  await expect(row('Cebula').first()).toContainText('3 szt.')
})
