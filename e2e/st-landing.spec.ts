import { expect, test } from '@playwright/test'
import { legendOf, openPw } from './lib/pw.ts'
import { openSignedIn, settled } from './lib/sl.ts'
import { heading, openSt, seedStA, tabOf, tabParam } from './lib/st.ts'

test.use({ locale: 'en-US' })

test.describe('stock detail landings and links', () => {
  test('TC-E-2729: #position with no tab opens Transactions and focuses Position', async ({ page }) => {
    const { user, adbe } = await seedStA()
    await openSt(page, user, adbe.id, '#position')
    await expect(tabOf(page, 'Transactions')).toHaveAttribute('aria-selected', 'true')
    await expect(heading(page, 'Position')).toBeFocused()
    expect(tabParam(page)).toBeNull()
  })

  test('TC-E-2730: the holdings ticker link on the portfolio page opens Transactions on Position', async ({ page }) => {
    const { user, portfolios, adbe } = await seedStA()
    await openPw(page, user, `/portfolios/${portfolios.Main.id}`)
    await page.getByRole('link', { name: 'ADBE' }).first().click()
    await expect(page).toHaveURL(new RegExp(`/stocks/${adbe.id}\\?tab=transactions#position$`))
    await expect(tabOf(page, 'Transactions')).toHaveAttribute('aria-selected', 'true')
    await expect(heading(page, 'Position')).toBeFocused()
  })

  test('TC-E-2731: a tab beats the hash and focus does not move', async ({ page }) => {
    const { user, adbe } = await seedStA()
    await openSt(page, user, adbe.id, '?tab=ceo#position')
    await expect(tabOf(page, 'CEO history')).toHaveAttribute('aria-selected', 'true')
    await expect(heading(page, 'Position')).toBeHidden()
    const active = await page.evaluate(() => document.activeElement?.tagName)
    expect(['BODY', 'H1']).toContain(active)
  })

  test('TC-E-2732: the ring legend link and the Edit stock link open Transactions on Position', async ({ page }) => {
    const { user, portfolios, adbe } = await seedStA()
    await openPw(page, user, `/portfolios/${portfolios.Main.id}?tab=weights`)
    await legendOf(page).getByRole('link').first().click()
    await expect(page).toHaveURL(new RegExp(`/stocks/${adbe.id}\\?tab=transactions#position$`))
    await expect(heading(page, 'Position')).toBeFocused()
    await openSignedIn(page, user, `/stocks/${adbe.id}/edit`)
    await settled(page)
    await page.getByRole('link', { name: /Position/ }).click()
    await expect(page).toHaveURL(new RegExp(`/stocks/${adbe.id}\\?tab=transactions#position$`))
    await expect(tabOf(page, 'Transactions')).toHaveAttribute('aria-selected', 'true')
    await expect(heading(page, 'Position')).toBeFocused()
  })
})
