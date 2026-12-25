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
            store.put({ ...dish, servings: 4, description: { zepsute: true } }).onsuccess = () => resolve()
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
