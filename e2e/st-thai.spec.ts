import { expect, test } from '@playwright/test'
import { expectNoEnglish, hasThai, switchInPlace } from './lib/i18n.ts'
import { apiRequests, openSt, pageOverflow, seedStA, tabList, tabOf } from './lib/st.ts'

test.use({ locale: 'en-US' })

const ALLOW = [/ADBE|KO|Adobe|Inc|Coca|Cola|Company|Main|Alt|TSMC|Shantanu|Narayen|Core|Watching|reason|First|Second|Third|Creative|software|USD|NASDAQ|US/]

test('TC-E-2742: in Thai the tab texts are Thai on every tab, with no request', async ({ page }) => {
  const { user, adbe } = await seedStA()
  await openSt(page, user, adbe.id)
  await switchInPlace(page, 'th')
  const seen = apiRequests(page)
  const tabs = tabList(page).getByRole('tab')
  await expect(tabs).toHaveCount(4)
  for (const text of await tabs.allInnerTexts()) expect(hasThai(text)).toBe(true)
  for (let i = 0; i < 4; i++) {
    await tabs.nth(i).click()
    await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true')
    await expectNoEnglish(page, `stock tabs ${i} (Thai)`, ALLOW)
  }
  expect(seen()).toEqual([])
})

test('TC-E-2740: the Thai tab list at 360 px does not widen the page and every tab is reachable', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const { user, adbe } = await seedStA()
  for (const search of ['', '?tab=transactions', '?tab=ceo', '?tab=financials']) {
    await openSt(page, user, adbe.id, search)
    await switchInPlace(page, 'th')
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
  }
  const tabs = tabList(page).getByRole('tab')
  for (let i = 0; i < 4; i++) {
    await tabs.nth(i).focus()
    await page.keyboard.press('Enter')
    await expect(tabs.nth(i)).toBeFocused()
  }
  await expect(tabOf(page, 'CEO history')).toHaveCount(0)
})
