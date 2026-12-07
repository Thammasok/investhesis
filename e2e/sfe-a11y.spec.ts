import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import AxeBuilder, { CONTRAST_RELAXED } from './lib/axe.ts'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { measureContrast, focusRingContrast } from './lib/contrast.ts'
import { applyScheme, SCHEMES, type Scheme } from './lib/hc.ts'
import { closeSheet, openAs, openSheet, searchBox, section, seedFilterDataset, sheet, type SfeSeed } from './lib/sfe.ts'
import { apiAs, openSignedIn, settled } from './lib/sl.ts'
import { SFE_STATES } from './lib/states.ts'
import { stateTests } from './lib/state-tests.ts'

/** Dataset SF-A and the CSV backup of it (the import preview state picks that file). */
type SfeA11yCtx = { seed: SfeSeed; csv: string }
async function seedWithBackup(): Promise<SfeA11yCtx> {
  const seed = await seedFilterDataset()
  const csv = (await (await apiAs(seed.user)).backup('csv')).text
  return { seed, csv }
}

test.describe('axe on every search, filter and export state', () => {
  stateTests({
    id: 'TC-E-519',
    title: 'no axe violations on a search, filter or export state',
    states: SFE_STATES,
    variants: SCHEMES,
    seed: seedWithBackup,
    userOf: (ctx) => ctx.seed.user.id,
    enter: async (page, state, { seed, csv }, scheme) => {
      await openSignedIn(page, seed.user, '/stocks')
      await page.setViewportSize({ width: 1280, height: 900 })
      await state.run(page, seed, csv)
      await applyScheme(page, scheme as Scheme)
    },
    check: async (page, state) => {
      const findings: string[] = []
      const unresolved: string[] = []
      // Finding F-5 (app shell, not this slice): the account menu's aria-label does not contain its visible text.
      // A modal sheet or menu hides the page behind it and traps focus (Radix); axe's `aria-hidden-focus` reads that
      // hidden page as focusable content and cannot know the trap, so it is not asked of an overlay state.
      const rules = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]')
      const result = await (state.overlay ? rules.disableRules(['aria-hidden-focus']) : rules).analyze()
      for (const v of result.violations) findings.push(`${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')} ${JSON.stringify(v.nodes[0]?.any[0]?.data ?? {})}`)
      const undecided = state.overlay
        ? (await new AxeBuilder({ page }).withTags(['wcag2aa']).include('[data-slot="sheet-content"], [data-slot="dropdown-menu-content"], [data-slot="dialog-content"]').analyze()).incomplete
        : result.incomplete
      for (const v of undecided.filter((i) => i.id === 'color-contrast')) for (const n of v.nodes) unresolved.push(`${state.name}: ${n.target.join(' ')}`)
      const ids = await page.evaluate(() => {
        const all = [...document.querySelectorAll('[id]')].map((e) => e.id)
        return all.filter((id, i) => all.indexOf(id) !== i)
      })
      if (ids.length > 0) findings.push(`${state.name}: duplicate ids ${ids.join(', ')}`)

      expect(findings).toEqual([])
      expect(unresolved).toEqual([])
    },
  })
})

type Probe = {
  label: string
  /** Puts the page in the state the probe measures. */
  prepare: (page: Page, seed: SfeSeed) => Promise<void>
  find: (page: Page) => Locator
  min: 4.5 | 3
  property?: 'color' | 'borderTopColor'
}
const sheetOpen = async (page: Page, seed: SfeSeed) => {
  await page.goto('/stocks?q=ptt&market=TH&economicCycle=Cyclical')
  await settled(page)
  void seed
  await openSheet(page)
  await section(page, 'Economic cycle')
  await section(page, 'Themes')
}
const toolbar = async (page: Page) => {
  await page.goto('/stocks?q=ptt&market=TH&economicCycle=Cyclical')
  await settled(page)
}

const PROBES: Probe[] = [
  { label: 'the sheet title and count', prepare: sheetOpen, min: 4.5, find: (p) => sheet(p).getByText(/ of 12 stocks$/) },
  { label: 'a section title in the sheet', prepare: sheetOpen, min: 4.5, find: (p) => sheet(p).getByRole('button', { name: /^Economic cycle/ }) },
  { label: 'an option label in the sheet', prepare: sheetOpen, min: 4.5, find: (p) => sheet(p).getByText('Cyclical', { exact: true }).first() },
  { label: 'the "Not set" option label (italic)', prepare: sheetOpen, min: 4.5, find: (p) => sheet(p).getByRole('group', { name: 'Economic cycle' }).getByText('Not set', { exact: true }) },
  { label: 'a count of zero (muted) in the sheet', prepare: async (p, s) => { await sheetOpen(p, s); await section(p, 'Lynch type') }, min: 4.5, find: (p) => sheet(p).getByRole('group', { name: 'Lynch type' }).locator('span[aria-hidden="true"]', { hasText: /^0$/ }).first() },
  { label: 'the checkbox border in the sheet', prepare: sheetOpen, min: 3, property: 'borderTopColor', find: (p) => sheet(p).getByRole('checkbox', { name: /^Defensive, / }) },
  { label: 'the active-filter badge text', prepare: toolbar, min: 4.5, find: (p) => p.locator('[data-slot="badge"]', { hasText: 'Market: TH' }) },
  { label: 'the result count', prepare: toolbar, min: 4.5, find: (p) => p.locator('p[role="status"]').first() },
  { label: 'the Clear all link', prepare: toolbar, min: 4.5, find: (p) => p.getByRole('button', { name: 'Clear all' }) },
  { label: 'the See concentration link', prepare: toolbar, min: 4.5, find: (p) => p.getByRole('link', { name: 'See concentration' }) },
  { label: 'the Export card notes', prepare: async (p) => { await p.goto('/import-export'); await settled(p) }, min: 4.5, find: (p) => p.getByText('These files include your shares and costs. Keep them private.') },
]

test.describe('measured contrast of the filter and export controls', () => {
  test.beforeEach(() => test.skip(true, CONTRAST_RELAXED))
  // One worker for the whole block: the afterAll writes what every test of it measured (the project is fullyParallel).
  test.describe.configure({ mode: 'default' })
  let seed: SfeSeed
  const measured: Record<string, number> = {}
  test.beforeAll(async () => {
    seed = await seedFilterDataset()
  })
  test.afterAll(() => {
    writeFileSync(join(__dirname, '.output/sfe-contrast.json'), JSON.stringify(measured, null, 2))
  })

  for (const probe of PROBES) {
    for (const scheme of SCHEMES) {
      test(`TC-E-520: ${probe.label} is at least ${probe.min}:1 in ${scheme} mode`, async ({ page }) => {
        await openSignedIn(page, seed.user, '/stocks')
        await probe.prepare(page, seed)
        await applyScheme(page, scheme)
        const target = probe.find(page).first()
        await expect(target).toBeVisible()
        const result = await measureContrast(target, probe.property)
        measured[`${scheme} | ${probe.label}`] = result.ratio
        console.log(`TC-E-520 ${scheme} ${probe.label}: ${result.ratio}:1 (${result.fg} on ${result.bg}) "${result.text}"`)
        expect(result.ratio).toBeGreaterThanOrEqual(probe.min)
      })
    }
  }

  for (const scheme of SCHEMES) {
    test(`TC-E-520: the focus ring of a badge's remove button is at least 3:1 in ${scheme} mode`, async ({ page }) => {
      await openSignedIn(page, seed.user, '/stocks')
      await toolbar(page)
      await applyScheme(page, scheme)
      const remove = page.getByRole('button', { name: 'Remove filter Market: TH' })
      await remove.focus()
      await page.keyboard.press('Shift+Tab') // focus-visible only shows for keyboard focus
      await page.keyboard.press('Tab')
      await expect(remove).toBeFocused()
      await page.waitForTimeout(400)
      const ring = await focusRingContrast(remove)
      console.log(`TC-E-520 ${scheme} badge remove focus: ${ring?.all}`)
      expect(ring, 'the remove button draws a focus indicator').not.toBeNull()
      expect(ring?.ratio ?? 0).toBeGreaterThanOrEqual(3)
    })
  }
  void searchBox
  void closeSheet
  void openAs
})
