import { expect, test } from '@playwright/test'
import { apiCalls, recordRequests } from './lib/i18n.ts'
import { apiAs, newUser, openSignedIn, settled, us } from './lib/sl.ts'
import { pickTheme, THEME_KEY, UNSAVED_KEY } from './lib/ut.ts'

// ui-theme v1.0 T-005 (TC-E-1859): the theme stays out of data. The log scan of the whole run is zz-api-logs.
test.use({ locale: 'en-US', colorScheme: 'light', actionTimeout: 15_000 })

test('TC-E-1859: addresses, requests and backup files are the same in both schemes, and the only new storage key is the theme', async ({ page }) => {
  test.setTimeout(120_000)
  const user = await newUser('e2e-ut-priv')
  const api = await apiAs(user)
  for (const t of ['AAA', 'BBB', 'CCC']) await api.stock(us(t, { gicsSector: 'Energy' }))
  const requests = recordRequests(page)
  const keysBefore: string[] = []

  const visit = async () => {
    const seen: string[] = []
    for (const path of ['/stocks', '/concentration', '/chains']) {
      const mark = requests.length
      await page.goto(path)
      await settled(page)
      seen.push(`${path} -> ${new URL(page.url()).pathname}${new URL(page.url()).search}`)
      seen.push(...apiCalls(requests.slice(mark)).sort())
    }
    return seen
  }
  await openSignedIn(page, user, '/stocks')
  await settled(page)
  keysBefore.push(...(await page.evaluate(() => Object.keys(localStorage))))
  const light = await visit()
  const backupLight = JSON.stringify((await api.backupJson()) as object).replace(/"(exportedAt|createdAt|updatedAt)":"[^"]*"/g, '')

  await pickTheme(page, 'Dark', { close: true })
  await expect.poll(async () => ((await api.settings()) as { theme?: string }).theme).toBe('dark')
  const dark = await visit()
  const backupDark = JSON.stringify((await api.backupJson()) as object).replace(/"(exportedAt|createdAt|updatedAt)":"[^"]*"/g, '')

  expect(dark).toEqual(light)
  expect(backupDark).toEqual(backupLight)
  expect(backupDark).not.toMatch(/"theme"/)
  const allCalls = apiCalls(requests)
  expect(allCalls.filter((c) => /theme/i.test(c))).toEqual([])
  expect(allCalls.filter((c) => c === 'PATCH /settings')).toHaveLength(1)
  const keysAfter = await page.evaluate(() => Object.keys(localStorage))
  expect(keysAfter.filter((k) => !keysBefore.includes(k)).sort()).toEqual([THEME_KEY])
  expect([THEME_KEY, UNSAVED_KEY].every((k) => k.startsWith('investhesis.'))).toBe(true)
})
