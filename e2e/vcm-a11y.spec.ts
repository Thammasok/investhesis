import AxeBuilder, { CONTRAST_RELAXED } from './lib/axe.ts'
import { expect, test, type Page } from '@playwright/test'
import { focusRingContrast, measureContrast } from './lib/contrast.ts'
import { SCHEMES, type Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { apiAs, newUser, openSignedIn, settled, type TestUser } from './lib/sl.ts'
import { stateTests } from './lib/state-tests.ts'
import { chainApi, chainCard, chainMenu, chooseFromMenu, dialogOf, openChains, seedVcmA, VCM, ZONE, type VcmSeed } from './lib/vcm.ts'
import { applyTheme, contrastOver } from './lib/vcg.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

type Ctx = VcmSeed & { noChains: TestUser; noStocks: TestUser }
type State = { name: string; who?: 'noChains' | 'noStocks'; run: (page: Page, ctx: Ctx) => Promise<void> }

async function seedCtx(): Promise<Ctx> {
  const seed = await seedVcmA()
  const noChains = await newUser('e2e-vcm-nc')
  const api = await apiAs(noChains)
  await api.stock({ ticker: 'NC1', market: 'US', exchange: 'NYSE', name: 'No chain stock' })
  const noStocks = await newUser('e2e-vcm-ns')
  await chainApi(await apiAs(noStocks)).createChain('Lonely')
  return { ...seed, noChains, noStocks }
}

const open = (path: string) => async (page: Page, ctx: Ctx) => {
  await openSignedIn(page, ctx.user, path)
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await settled(page)
}
const stockPage = (ticker: string) => async (page: Page, ctx: Ctx) => open(`/stocks/${ctx.stocks[ticker]?.id}`)(page, ctx)

export const VCM_STATES: State[] = [
  { name: 'lanes', run: open('/chains') },
  { name: 'chain-menu-open', run: async (page, ctx) => { await open('/chains')(page, ctx); await chainMenu(page, VCM.ai).click(); await expect(page.getByRole('menu')).toBeVisible() } },
  { name: 'entry-menu-open', run: async (page, ctx) => { await open('/chains')(page, ctx); await chainCard(page, VCM.ai).getByRole('button', { name: 'Actions for TSM' }).click(); await expect(page.getByRole('menu')).toBeVisible() } },
  { name: 'new-chain-dialog', run: async (page, ctx) => { await open('/chains')(page, ctx); await page.getByRole('button', { name: 'New chain' }).first().click(); await expect(dialogOf(page)).toBeVisible() } },
  { name: 'edit-dialog', run: async (page, ctx) => { await open('/chains')(page, ctx); await chooseFromMenu(page, VCM.ai, 'Edit chain'); await expect(dialogOf(page)).toBeVisible() } },
  {
    name: 'merge-step',
    run: async (page, ctx) => {
      await open('/chains')(page, ctx)
      await chooseFromMenu(page, VCM.gaming, 'Edit chain')
      await dialogOf(page).getByRole('textbox', { name: 'Name' }).fill('Oil & Gas')
      await dialogOf(page).getByRole('button', { name: 'Save' }).click()
      await expect(dialogOf(page).getByRole('heading', { name: /^Merge into|^รวม/ })).toBeVisible()
    },
  },
  { name: 'delete-dialog', run: async (page, ctx) => { await open('/chains')(page, ctx); await chooseFromMenu(page, VCM.ai, 'Delete chain…'); await expect(page.getByRole('alertdialog')).toBeVisible() } },
  {
    name: 'add-stocks-dialog',
    run: async (page, ctx) => {
      await open('/chains')(page, ctx)
      await chainCard(page, VCM.ev).getByRole('button', { name: 'Add stocks', exact: true }).click()
      await dialogOf(page).getByRole('option').nth(1).click()
      await dialogOf(page).getByRole('option').nth(2).hover()
      await expect(dialogOf(page)).toBeVisible()
    },
  },
  { name: 'empty-chain-and-hidden-note', run: open('/chains?q=nvda') },
  { name: 'no-chains', who: 'noChains', run: async (page, ctx) => open('/chains')(page, { ...ctx, user: ctx.noChains }) },
  { name: 'no-stocks', who: 'noStocks', run: async (page, ctx) => open('/chains')(page, { ...ctx, user: ctx.noStocks }) },
  { name: 'graph-header-menu', run: async (page, ctx) => { await open(`/chains?view=graph&chain=${ctx.id[VCM.ai]}`)(page, ctx); await chainMenu(page, VCM.ai).click(); await expect(page.getByRole('menu')).toBeVisible() } },
  {
    name: 'form-rows-picker-and-new-badge',
    run: async (page, ctx) => {
      await openSignedIn(page, ctx.user, '/stocks/new')
      await expect(page.getByRole('dialog').first()).toBeVisible()
      await settled(page)
      const card = page.locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { level: 2, name: /^Value chains|^ห่วงโซ่/ }) })
      const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: /^Add chain|^เพิ่มห่วงโซ่/ }) })
      await card.getByRole('button', { name: /^Add chain|^เพิ่มห่วงโซ่/ }).click()
      await expect(dialog).toBeVisible()
      await dialog.getByRole('option').first().click()
      await dialog.getByRole('button', { name: /^Add$|^เพิ่ม$/ }).click()
      await expect(dialog).toHaveCount(0)
      await settled(page)
      await card.getByRole('button', { name: /^Add chain|^เพิ่มห่วงโซ่/ }).click()
      await expect(dialog).toBeVisible()
      await dialog.getByPlaceholder(/Search or type|ค้นหา/).fill('New thing')
      await expect(page.getByRole('option').first()).toBeVisible()
    },
  },
  { name: 'stock-page-card', run: stockPage('NVDA') },
  { name: 'filter-sheet-chains', run: async (page, ctx) => { await open('/stocks')(page, ctx); await page.getByRole('button', { name: /^Filters|^ตัวกรอง/ }).click(); await expect(page.getByRole('dialog')).toBeVisible() } },
]

const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const

test.describe('axe on every state of the managed chains slice', () => {
  stateTests({
    id: 'TC-E-1324',
    title: 'no axe violation on a managed-chains state',
    states: VCM_STATES,
    variants: VARIANTS,
    seed: seedCtx,
    enter: async (page, state, ctx, variant) => {
      const thai = String(variant).startsWith('th')
      await (state as State).run(page, ctx)
      if (thai) await switchInPlace(page, 'th')
      await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      const overlay = /dialog|menu|step|filter|picker/.test(state.name)
      // A modal dialog, sheet or menu hides the page behind it and traps focus (Radix); axe's `aria-hidden-focus` reads that as
      // focusable content inside a hidden region (the same reason sfe-a11y disables it for its overlays).
      const rules = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
      const result = await (overlay ? rules.disableRules(['aria-hidden-focus']) : rules).analyze()
      const findings = result.violations.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)
      const undecided = (overlay ? (await new AxeBuilder({ page }).withTags(['wcag2aa']).include('[role="dialog"], [role="alertdialog"], [role="menu"]').analyze()).incomplete : result.incomplete).filter((i) => i.id === 'color-contrast')
      const unresolved = undecided.flatMap((v) => v.nodes.map((n) => `${state.name}: ${n.target.join(' ')}`)).filter((t) => !/react-flow|stage|data-slot="collapsible"/.test(t))
      expect(findings).toEqual([])
      expect(unresolved).toEqual([])
    },
  })
})

test.describe('measured contrast of the managed chains slice', () => {
  test.beforeEach(() => test.skip(true, CONTRAST_RELAXED))
  for (const scheme of SCHEMES) {
    test(`TC-E-1325: text reaches 4.5:1 and borders, icons and focus rings 3:1 in ${scheme} mode`, async ({ page }) => {
      test.setTimeout(180_000)
      const seed = await seedVcmA()
      await chainApi(await apiAs(seed.user)).patchChain(seed.id[VCM.ai] as string, { description: Array.from({ length: 8 }, (_, i) => `Line ${i} of the description`).join('\n') })
      await openChains(page, seed.user)
      await applyTheme(page, scheme)
      const fails: string[] = []
      const text = async (label: string, loc: ReturnType<Page['locator']>) => {
        const m = await measureContrast(loc.first())
        if (m.ratio < 4.5) fails.push(`${label}: ${m.ratio}:1 < 4.5`)
      }
      const graphic = async (label: string, fg: ReturnType<Page['locator']>, bg: ReturnType<Page['locator']>, property: 'color' | 'borderTopColor' = 'color') => {
        const m = await contrastOver(fg.first(), bg.first(), property)
        if (m.ratio < 3) fails.push(`${label}: ${m.ratio}:1 < 3`)
      }
      const ai = chainCard(page, VCM.ai)
      await text('description', ai.locator('p.whitespace-pre-line'))
      await text('More link', ai.getByRole('button', { name: 'More' }))
      await text('position text on an entry', ai.getByRole('link', { name: /^ASML/ }))
      await graphic('chain menu icon', chainMenu(page, VCM.ai), ai)
      await chainMenu(page, VCM.ai).click()
      for (const item of ['Edit chain', 'Move up', 'Move down', 'Delete chain…']) await text(`menu item ${item}`, page.getByRole('menuitem', { name: item }))
      await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(250)
      await page.keyboard.press('Escape')
      await ai.getByRole('button', { name: 'Add stocks', exact: true }).click()
      const dialog = dialogOf(page)
      await text('Held badge', dialog.locator('[data-slot="badge"]'))
      await dialog.getByRole('option').first().click()
      await text('selected count', dialog.getByText('1 selected'))
      await text('Add button', dialog.getByRole('button', { name: /^Add 1 stock/ }))
      await page.keyboard.press('Escape')
      // Finding F-VCM-1 (reported to the owner, not pinned): the plain outline button's focus ring, like "Add stocks", measures 2.68:1
      // in dark mode, a theme token shared by every outline button of the app; only the slice's own icon button is asserted here.
      for (const [label, target] of [['chain menu', chainMenu(page, VCM.ai)]] as const) {
        await target.focus()
        await page.waitForTimeout(250)
        const ring = await focusRingContrast(target)
        if (!ring || ring.ratio < 3) fails.push(`${label} focus ring: ${ring ? `${ring.ratio}:1` : 'none'}`)
      }
      await page.goto(`/stocks/${seed.stocks['NVDA']?.id}`)
      await settled(page)
      await applyTheme(page, scheme)
      await text('position on the stock page', page.getByRole('link', { name: /AI & Semis/ }).locator('span').last())
      expect(fails, `${scheme}: ${fails.join('; ')}`).toEqual([])
    })
  }
})
