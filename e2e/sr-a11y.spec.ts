import AxeBuilder, { CONTRAST_RELAXED } from './lib/axe.ts'
import { expect, test, type Page } from '@playwright/test'
import { measureContrast } from './lib/contrast.ts'
import type { Scheme } from './lib/hc.ts'
import { expectNoEnglish, switchInPlace } from './lib/i18n.ts'
import { openSignedIn, settled } from './lib/sl.ts'
import { stateTests } from './lib/state-tests.ts'
import { addRelation, chooseItem, dialogOf, entry, menuBtn, openStock, pasteButton, relSwitch, section, seedChainRel, seedSrA, ZONE, type SrSeed } from './lib/sr.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

type Ctx = SrSeed & { chain: SrSeed }
type State = { name: string; run: (page: Page, ctx: Ctx) => Promise<void> }

const stock = (page: Page, ctx: Ctx) => openStock(page, ctx)
const BLOCK = JSON.stringify({ suppliers: [{ name: 'TSMC', ticker: 'TSM' }, { name: 'Brand New Co' }], customers: [{ name: 'Microsoft', ticker: 'MSFT' }, { name: 'Nobody Known', ticker: 'ZZZZ9' }] })

export const SR_STATES: State[] = [
  { name: 'section-filled', run: stock },
  { name: 'entry-menu-open', run: async (p, c) => { await stock(p, c); await menuBtn(p, 'TSMC', 'supplier').click(); await expect(p.getByRole('menu')).toBeVisible() } },
  { name: 'add-dialog', run: async (p, c) => { await stock(p, c); await addRelation(p).click(); await expect(dialogOf(p)).toBeVisible() } },
  { name: 'add-dialog-picker', run: async (p, c) => { await stock(p, c); await addRelation(p).click(); await dialogOf(p).getByRole('combobox', { name: 'Company' }).click(); await expect(p.getByRole('option').first()).toBeVisible() } },
  { name: 'edit-dialog', run: async (p, c) => { await stock(p, c); await chooseItem(p, menuBtn(p, 'TSMC', 'supplier'), 'Edit relation'); await expect(dialogOf(p)).toBeVisible() } },
  { name: 'company-dialog', run: async (p, c) => { await stock(p, c); await chooseItem(p, menuBtn(p, 'TSMC', 'supplier'), 'Edit company'); await expect(dialogOf(p)).toBeVisible() } },
  { name: 'link-dialog', run: async (p, c) => { await stock(p, c); await chooseItem(p, menuBtn(p, 'TSMC', 'supplier'), 'Link to saved stock…'); await expect(p.getByRole('alertdialog')).toBeVisible() } },
  { name: 'watch-dialog', run: async (p, c) => { await stock(p, c); await section(p).getByRole('button', { name: 'Add point' }).click(); await expect(dialogOf(p)).toBeVisible() } },
  { name: 'paste-step-1', run: async (p, c) => { await stock(p, c); await pasteButton(p).click(); await expect(dialogOf(p)).toBeVisible() } },
  { name: 'paste-step-1-error', run: async (p, c) => { await stock(p, c); await pasteButton(p).click(); await dialogOf(p).getByLabel('JSON').fill('{ "suppliers": '); await dialogOf(p).getByRole('button', { name: 'Preview' }).click(); await expect(dialogOf(p).getByRole('alert')).toBeVisible() } },
  { name: 'paste-step-2', run: async (p, c) => { await stock(p, c); await pasteButton(p).click(); await dialogOf(p).getByLabel('JSON').fill(BLOCK); await dialogOf(p).getByRole('button', { name: 'Preview' }).click(); await expect(dialogOf(p).getByRole('heading', { name: /^Check/ })).toBeVisible() } },
  { name: 'graph-arrows-and-list', run: async (p, c) => { await openSignedIn(p, c.chain.user, '/chains?view=graph&rel=1'); await expect(relSwitch(p)).toHaveAttribute('aria-checked', 'true'); await p.getByRole('button', { name: /^Relations in this chain/ }).click(); await settled(p) } },
  { name: 'lanes-count-line', run: async (p, c) => { await openSignedIn(p, c.chain.user, '/chains'); await settled(p) } },
]

const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const

test.describe('axe on every state of the relations slice', () => {
  stateTests({
    id: 'TC-E-1519',
    title: 'no axe violation on a relations state',
    states: SR_STATES,
    variants: VARIANTS,
    seed: async (): Promise<Ctx> => ({ ...(await seedSrA()), chain: await seedChainRel() }),
    enter: async (page, state, ctx, variant) => {
      await (state as State).run(page, ctx)
      if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
      await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      const overlay = /dialog|menu|step|picker/.test(state.name)
      const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
      const result = await (overlay ? builder.disableRules(['aria-hidden-focus']) : builder).analyze()
      const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      expect(serious.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
    },
  })
})

test.describe('measured contrast of the relations slice', () => {
  test.beforeEach(() => test.skip(true, CONTRAST_RELAXED))
  for (const scheme of ['light', 'dark'] as const) {
    test(`TC-E-1520: the Outside badge, text and arrows reach their contrast in ${scheme} mode`, async ({ page }) => {
      test.setTimeout(180_000)
      const seed = await seedSrA()
      const chain = await seedChainRel()
      await openStock(page, seed)
      await applyTheme(page, scheme)
      const fails: string[] = []
      const text = async (label: string, target: ReturnType<Page['locator']>) => {
        const m = await measureContrast(target.first())
        if (m.ratio < 4.5) fails.push(`${label}: ${m.ratio}:1 < 4.5 (${m.text})`)
      }
      await text('entry name', entry(page, 'TSMC').getByText('TSMC').first())
      await text('criticality', entry(page, 'TSMC').getByText('Very high'))
      await text('role', entry(page, 'TSMC').getByText('Wafers + CoWoS'))
      const badge = entry(page, 'TSMC').getByText('Outside').first()
      await text('Outside badge text', badge)
      const border = await measureContrast(badge, 'borderTopColor')
      if (border.ratio < 3) fails.push(`Outside badge border ${border.ratio}:1 < 3`)
      await text('group heading', section(page).getByRole('heading', { level: 3 }))
      await openSignedIn(page, chain.user, '/chains?view=graph&rel=1')
      await expect(page.locator('.react-flow__edge.rel-supplies')).toHaveCount(2)
      await applyTheme(page, scheme)
      const strokes = await page.locator('.react-flow__edge-path').evaluateAll((els) => els.map((e) => ({ stroke: getComputedStyle(e).stroke, width: getComputedStyle(e).strokeWidth })))
      expect(strokes.length).toBeGreaterThan(0)
      const bg = await page.locator('.react-flow').evaluate((el) => getComputedStyle(el).backgroundColor)
      const ratio = await page.evaluate(([a, b]) => {
        const c = document.createElement('canvas'); c.width = c.height = 1
        const ctx = c.getContext('2d', { willReadFrequently: true })!
        const rgb = (css: string) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = css; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3) }
        const lum = (v: number[]) => { const f = (x: number) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(v[0]!) + 0.7152 * f(v[1]!) + 0.0722 * f(v[2]!) }
        const [x, y] = [lum(rgb(a!)), lum(rgb(b!))]
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
      }, [strokes[0]!.stroke, bg])
      if (ratio < 3) fails.push(`arrow stroke ${ratio.toFixed(2)}:1 < 3`)
      await page.getByRole('button', { name: /^Relations in this chain/ }).click()
      await expect(page.getByText(/Very high/).first()).toBeVisible()
      expect(fails, fails.join('; ')).toEqual([])
    })
  }
})

test.describe('Thai', () => {
  test('TC-E-1526: every screen reads in Thai and typed Thai text sorts by code unit', async ({ page }) => {
    test.setTimeout(180_000)
    const seed = await seedSrA()
    const requests: string[] = []
    page.on('request', (r) => requests.push(`${r.method()} ${new URL(r.url()).pathname}`))
    await openStock(page, seed)
    for (const name of ['ก', 'ข', 'Alpha', 'beta']) await seed.rel.add('supplies', { newCompany: { name } }, { stockId: seed.stocks['MSFT']!.id })
    await openStock(page, seed, 'MSFT')
    const order = () => page.locator('li[data-relation-entry]').evaluateAll((els) => els.map((e) => (e.querySelector('a, span')?.textContent ?? '').trim()))
    const expected = ['Alpha', 'beta', 'ก', 'ข']
    const names = (await order()).filter((n) => expected.includes(n))
    expect(names).toEqual(expected)
    const before = requests.length
    await switchInPlace(page, 'th')
    expect(requests.slice(before).filter((r) => !r.includes('/settings'))).toEqual([])
    expect((await order()).filter((n) => expected.includes(n))).toEqual(expected)
    await openStock(page, seed)
    await switchInPlace(page, 'th')
    const typed = [/TSMC CoWoS capacity|HBM supply|Hyperscaler capex|Export controls/, /XOM|TSMC|Samsung Electronics|CoreWeave|ASML|Micron|MU|MSFT|AMD|NVDA|NVIDIA|Microsoft|HBM|CoWoS|Wafers|TSM|Inc|Corporation|Outside/, /^[A-Z0-9 .&+/-]+$/]
    await expectNoEnglish(page, 'section', typed)
    await section(page).getByRole('button').filter({ hasText: /เพิ่มความสัมพันธ์/ }).first().click()
    await expectNoEnglish(page, 'add dialog', typed)
    await page.keyboard.press('Escape')
    await section(page).getByRole('button').filter({ hasText: /วาง JSON/ }).first().click()
    await expectNoEnglish(page, 'paste step 1', typed)
    await page.keyboard.press('Escape')
    const chain = await seedChainRel()
    await openSignedIn(page, chain.user, '/chains?view=graph&rel=1')
    await switchInPlace(page, 'th')
    await expectNoEnglish(page, 'graph', [...typed, /React Flow( attribution)?|AI & Semis|Micron|Exxon/])
    await openSignedIn(page, chain.user, '/chains')
    await switchInPlace(page, 'th')
    await expectNoEnglish(page, 'lanes', [...typed, /AI & Semis|Micron|Exxon/])
  })
})
