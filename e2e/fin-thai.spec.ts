import { expect, test } from '@playwright/test'
import { ADBE_FILES, finPanel, FIN_STATES, fixtureText, openFin, seedFinStates, seedFinA } from './lib/fin.ts'
import { expectNoEnglish, hasThai, switchInPlace } from './lib/i18n.ts'
import { applyTheme } from './lib/vcg.ts'
import { openSt, pageOverflow, tabList } from './lib/st.ts'

test.use({ locale: 'en-US' })

// File labels stay as stored (English in the table body and in the dialogs' item lists), so every label of the three files is allowed.
type Item = { label: string; children?: Item[] }
const labelsOf = (items: Item[]): string[] => items.flatMap((i) => [i.label, ...labelsOf(i.children ?? [])])
const FILE_LABELS = ADBE_FILES.flatMap((f) => {
  const file = JSON.parse(fixtureText(f)) as { annual: { items: Item[] }; quarterly?: { items: Item[] } }
  return [...labelsOf(file.annual.items), ...labelsOf(file.quarterly?.items ?? [])]
})
const ALLOW = [...new Set(FILE_LABELS), 'Adobe Inc.', 'Bare Corp', 'BARE', 'ADBE', 'MSFT', 'Yahoo Finance', 'Yahoo', 'TTM', 'msft_income.json', ...ADBE_FILES]

test.describe('financials in Thai', () => {
  test('TC-E-2680: the filled states and dialogs are Thai, file labels stay English, in light and dark', async ({ page }) => {
    test.setTimeout(240_000)
    const ctx = await seedFinStates()
    for (const state of FIN_STATES.filter((x) => x.name !== 'delete-confirm')) {
      await state.run(page, ctx)
      await switchInPlace(page, 'th')
      for (const scheme of ['light', 'dark'] as const) {
        await applyTheme(page, scheme)
        await expectNoEnglish(page, `${state.name} (th ${scheme})`, ALLOW)
      }
    }
  })

  // F-FIN-15: the delete confirm names the period with its English words ("2025-11-30 annual income statement") inside a Thai title.
  test.fail('TC-E-2680 [F-FIN-15] the delete confirm is fully Thai', async ({ page }) => {
    const ctx = await seedFinStates()
    const state = FIN_STATES.find((x) => x.name === 'delete-confirm')!
    await state.run(page, ctx)
    await switchInPlace(page, 'th')
    await expectNoEnglish(page, 'delete-confirm (th)', ALLOW)
  })

  test('TC-E-2680 the four-tab list is Thai and at 360 px scrolls in its own box with no page overflow', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    const { user, adbe } = await seedFinA()
    await openSt(page, user, adbe.id, '?tab=financials')
    await switchInPlace(page, 'th')
    const tabs = tabList(page).getByRole('tab')
    await expect(tabs).toHaveCount(4)
    for (const text of await tabs.allInnerTexts()) expect(hasThai(text)).toBe(true)
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
    const scrolls = await tabList(page).evaluate((el) => getComputedStyle(el.parentElement!).overflowX)
    expect(scrolls).toBe('auto')
  })

  test('TC-E-2680 the starter-tree names in the Add dialog are Thai', async ({ page }) => {
    const { user, adbe } = await seedFinStates().then((c) => ({ user: c.user, adbe: c.bare.adbe }))
    await openFin(page, user, adbe.id)
    await switchInPlace(page, 'th')
    await finPanel(page).locator('[data-period-add]').first().click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    const labels = await dialog.locator('label').allInnerTexts()
    expect(labels.filter((t) => hasThai(t)).length).toBeGreaterThan(5)
  })
})
