import { expect, test } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

test('brak pliku aplikacji: komunikat, a po naprawie normalny start', async ({ page }) => {
  let broken = true
  await page.route('**/assets/*.js', (r) => (broken ? r.fulfill({ status: 404 }) : r.continue()))
  await page.goto('./')
  await expect(page.getByText('Nie udało się wczytać aplikacji.')).toBeVisible()
  broken = false
  await page.getByRole('button', { name: 'Napraw i otwórz ponownie' }).click()
  await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible()
  await expect(page.locator('#boot')).toHaveCount(0)
})

test('baza danych nie odpowiada: komunikat', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => new EventTarget() as IDBOpenDBRequest
  })
  await page.goto('./')
  await expect(page.getByText('Nie mogę odczytać danych')).toBeVisible({ timeout: 12_000 })
})

test('błąd jednego ekranu: komunikat, a inne zakładki działają', async ({ page }) => {
  await page.goto('./#/dania')
  await page.getByRole('button', { name: 'Wstaw 9 przykładowych dań' }).click()
  await expect(page.getByRole('button', { name: 'Leczo' })).toBeVisible()
  // psujemy nazwę jednego produktu wprost w bazie
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('co-na-obiad')
        open.onsuccess = () => {
          const store = open.result.transaction('records', 'readwrite').objectStore('records')
          const all = store.getAll()
          all.onsuccess = () => {
            const dish = all.result.find((r) => r.name === 'Leczo')
            store.put({ ...dish, description: { zepsute: true }, updatedAt: Date.now() + 1000 }).onsuccess = () => resolve()
          }
        }
      }),
  )
  await page.reload()
  await page.getByRole('button', { name: 'Leczo' }).click()
  await expect(page.getByText('Coś poszło nie tak')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Zapisz kopię danych' }).click()
  await download
  await page.locator('nav').getByRole('button', { name: 'Plan' }).click()
  await expect(page.getByText('Coś poszło nie tak')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '+ Dodaj obiad' }).first()).toBeVisible()
})

test('baza zacina się w trakcie zakupów: odhaczanie i ponowny start działają dalej', async ({ page }) => {
  // Po ustawieniu flagi żadna transakcja się nie kończy, a baza nie daje się otworzyć.
  await page.addInitScript(() => {
    const stuck = () => localStorage.getItem('test.stuck') === '1'
    const open = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (...args) {
      return stuck() ? (new EventTarget() as IDBOpenDBRequest) : open.apply(this, args)
    }
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      return stuck() ? (new EventTarget() as IDBRequest<IDBValidKey>) : put.apply(this, args)
    }
  })
  await page.goto('./#/dania')
  await page.getByRole('button', { name: 'Wstaw 9 przykładowych dań' }).click()
  await page.locator('nav').getByRole('button', { name: 'Plan' }).click()
  await page.getByRole('button', { name: '+ Dodaj obiad' }).first().click()
  await page.getByRole('button', { name: 'Leczo' }).click()
  await page.locator('nav').getByRole('button', { name: 'Zakupy' }).click()
  const box = (name: string) => page.getByRole('checkbox', { name })
  await box('Cebula').click()
  await page.evaluate(() => localStorage.setItem('test.stuck', '1'))
  for (const name of ['Cukinia', 'Papryka', 'Kiełbasa']) {
    await box(name).click()
    await expect(box(name)).toBeChecked({ timeout: 1000 })
  }
  await page.reload()
  await expect(box('Kiełbasa')).toBeChecked({ timeout: 1500 })
  await box('Olej').click()
  await expect(box('Olej')).toBeChecked({ timeout: 1000 })

  // Gdy baza wróci, zmiany same do niej trafiają, także bez kopii podręcznej.
  await page.evaluate(() => localStorage.removeItem('test.stuck'))
  await page.reload()
  await expect(box('Olej')).toBeChecked()
  await page.waitForTimeout(1000)
  await page.evaluate(() => localStorage.removeItem('cno.data'))
  await page.reload()
  await expect(page.getByText('W koszyku: 5 z')).toBeVisible()
  await expect(box('Papryka')).toBeChecked()
})

test('dane z poprzedniej wersji, zapisane tylko w bazie, zostają', async ({ page }) => {
  await page.goto('./#/dania')
  await page.getByRole('button', { name: 'Wstaw 9 przykładowych dań' }).click()
  await expect(page.getByRole('button', { name: 'Leczo' })).toBeVisible()
  await page.waitForTimeout(500)
  await page.evaluate(() => localStorage.removeItem('cno.data'))
  await page.reload()
  await expect(page.getByRole('button', { name: 'Leczo' })).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('cno.data')?.includes('Leczo'))).toBe(true)
})

test('dwa okna aplikacji widzą swoje zmiany i nic nie ginie', async ({ context }) => {
  const [a, b] = [await context.newPage(), await context.newPage()]
  for (const p of [a, b]) await p.goto('http://localhost:4173/co-na-obiad/#/zakupy')
  const add = async (p: typeof a, name: string) => {
    await p.getByLabel('Produkt', { exact: true }).fill(name)
    await p.getByRole('button', { name: 'Dodaj', exact: true }).click()
  }
  await add(a, 'Ser')
  await expect(b.getByRole('checkbox', { name: 'Ser' })).toBeVisible()
  await Promise.all([add(a, 'Chleb'), add(b, 'Mleko')])
  await b.getByRole('checkbox', { name: 'Ser' }).click()
  for (const p of [a, b]) {
    await expect(p.getByRole('checkbox')).toHaveCount(3)
    await expect(p.getByRole('checkbox', { name: 'Ser' })).toBeChecked()
  }
})
