import { expect, test, type Page } from '@playwright/test'
import { recordContrast } from './lib/axe.ts'
import { focusRingContrast } from './lib/contrast.ts'
import { applyScheme, SCHEMES, seedHoldingsDataset } from './lib/hc.ts'
import { openSignedIn, settled } from './lib/sl.ts'

const focused = (page: Page) => page.locator(':focus')
/** The accessible label of the focused element (aria-label, then text). */
const focusLabel = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    const labelled = (el as HTMLButtonElement | null)?.labels?.[0]?.textContent
    return el ? (el.getAttribute('aria-label') ?? labelled ?? el.textContent ?? el.tagName).trim().slice(0, 40) : ''
  })

/** Every focused element must show a ring or outline, at least 3:1 (WCAG 1.4.11). */
async function expectVisibleFocus(page: Page, where: string, ratios: number[]) {
  // The ring fades in with a transition: measure once two samples twenty frames apart agree.
  const frames = () => page.evaluate(() => new Promise<void>((resolve) => { let n = 0; const tick = () => (++n >= 20 ? resolve() : requestAnimationFrame(tick)); tick() }))
  let result = await focusRingContrast(focused(page))
  for (let i = 0; i < 6; i++) {
    await frames()
    const again = await focusRingContrast(focused(page))
    const same = again?.ratio === result?.ratio
    result = again
    if (same) break
  }
  expect(result, `${where}: ${await focusLabel(page)} has no focus indicator`).not.toBeNull()
  ratios.push(result?.ratio ?? 0)
}

test.describe('keyboard-only journeys', () => {
  test.use({ actionTimeout: 15_000 })
  for (const scheme of SCHEMES) {
    test(`TC-E-418: the focus indicator of the concentration page controls is at least 3:1 in ${scheme} mode`, async ({ page }) => {
      // Arrange
      const { user } = await seedHoldingsDataset()
      await openSignedIn(page, user, '/concentration')
      await settled(page)
      await applyScheme(page, scheme)
      await page.getByRole('heading', { level: 1, name: 'Concentration' }).evaluate((h) => (h as HTMLElement).focus())

      // Act: the first four stops are Settings, Scope, Group by and Measure, then a ticker link
      const measured: string[] = []
      const ratios: number[] = []
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Tab')
        await expectVisibleFocus(page, `tab ${i + 1}`, ratios)
        measured.push(`${await focusLabel(page)} ${ratios.at(-1)}:1`)
      }
      // A ticker link in an expanded group
      const expand = page.getByRole('button', { name: 'Show stocks in Information Technology' })
      await expand.focus()
      await page.keyboard.press('Space')
      await page.getByRole('table').getByRole('link', { name: 'NVDA', exact: true }).focus()
      await expectVisibleFocus(page, 'ticker link', ratios)
      measured.push(`NVDA link ${ratios.at(-1)}:1`)
      console.log(`TC-E-418 ${scheme} focus indicator: ${measured.join(' | ')}`)

      // Assert
      recordContrast('TC-E-418 focus indicator', Math.min(...ratios), 3)
    })
  }
})

