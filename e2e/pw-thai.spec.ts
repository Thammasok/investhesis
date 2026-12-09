import { expect, test } from '@playwright/test'
import { expectNoEnglish, hasThai, switchInPlace } from './lib/i18n.ts'
import { centreOf, openPw, seedPwA } from './lib/pw.ts'

test.use({ locale: 'en-US' })

test('TC-E-2211: in Thai the panel texts are Thai, numbers keep Arabic digits and dates use Thai months with CE years', async ({ page }) => {
  const { user, portfolios } = await seedPwA()
  await openPw(page, user, `/portfolios/${portfolios.Dime.id}`)
  await switchInPlace(page, 'th')
  // The English card locators no longer match: find the cards by what they hold.
  const ring = page.locator('[data-slot="card"]').filter({ has: page.getByRole('figure') })
  const trades = page.locator('[data-slot="card"]').filter({ has: page.locator('[data-slot="data-table"]') }).first()
  await expect(ring.getByRole('heading', { level: 2 })).toHaveText(/[฀-๿]/)
  const figure = ring.getByRole('figure')
  const name = await figure.evaluate((el) => document.getElementById(el.getAttribute('aria-describedby') ?? '')?.textContent ?? '')
  expect(hasThai(name)).toBe(true)
  await expect(centreOf(page)).toContainText('฿4,940.50')
  const rows = await trades.getByRole('row').allInnerTexts()
  expect(rows.slice(1).some((r) => /\d{1,2} (ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.) 2026/.test(r))).toBe(true)
  await ring.getByRole('button', { name: /^อื่น/ }).click()
  await expectNoEnglish(page, 'portfolio panel (Thai)', [/NVDA|AAPL|MSFT|AMD|PTT|CPALL|AOT|SCB|BDMS|KBANK|ADVANC|Incorporated|Public|Company|Sold|Dime|Inc|Out|OLD|add|PW|SENTINEL|NOTE/])
})
