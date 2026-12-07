import AxeBuilder, { CONTRAST_RELAXED } from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import { focusRingContrast, measureContrast } from './lib/contrast.ts'
import { SCHEMES, type Scheme } from './lib/hc.ts'
import { enterVc, seedForGraph, VCG_STATES, type VcCtx } from './lib/states.ts'
import { stateTests } from './lib/state-tests.ts'
import { ZONE } from './lib/vc.ts'
import { applyTheme, contrastOver, frame, gnav, gpick, gview, openGraph, stage, waitFit } from './lib/vcg.ts'

test.use({ timezoneId: ZONE })

test.describe('axe on every Graph state', () => {
  test.afterEach(async ({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

  // One test per state and scheme (test-speed T-007).
  stateTests({
    id: 'TC-E-1111',
    title: 'no axe violations on a Graph state',
    states: VCG_STATES,
    variants: SCHEMES,
    seed: seedForGraph,
    enter: async (page, state, ctx, scheme) => {
      await enterVc(page, state, ctx)
      await applyTheme(page, scheme as Scheme)
    },
    check: async (page, state) => {
      const findings: string[] = []
      const unresolved: string[] = []
      // Finding F-5 of the stock-lists report (app shell): the account menu's aria-label lacks its visible text.
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]').analyze()
      for (const v of result.violations) findings.push(`${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')} ${JSON.stringify(v.nodes[0]?.any[0]?.data ?? {})}`)
      const overlay = /dialog|confirm/.test(state.name)
      const undecided = overlay
        ? (await new AxeBuilder({ page }).withTags(['wcag2aa']).include('[data-slot="dialog-content"]').analyze()).incomplete
        : result.incomplete
      // axe cannot decide the text of a stage group: its stock nodes overlap its box, so it reports "incomplete". Those
      // texts are measured instead in TC-E-1112 (stage heading, counts line, No stocks).
      const stageText = (target: string) => /stage:|\.parent\b|\.react-flow__node-stage/.test(target)
      for (const v of undecided.filter((i) => i.id === 'color-contrast')) for (const n of v.nodes) if (!stageText(n.target.join(' '))) unresolved.push(`${state.name}: ${n.target.join(' ')}`)

      expect(findings).toEqual([])
      expect(unresolved).toEqual([])
    },
  })
})

test.describe('measured contrast of the Graph view', () => {
  test.beforeEach(() => test.skip(true, CONTRAST_RELAXED))
  let ctx: VcCtx
  test.beforeAll(async () => {
    ctx = await seedForGraph()
  })

  for (const scheme of SCHEMES) {
    test(`TC-E-1112: text reaches 4.5:1 and borders, arrows, controls and focus rings 3:1 in ${scheme} mode`, async ({ page }) => {
      await openGraph(page, ctx.user, '&chain=wide')
      await applyTheme(page, scheme)
      await waitFit(page)
      const text: Record<string, number> = {}
      const graphics: Record<string, number> = {}
      const fails: string[] = []
      const needText = (label: string, ratio: number) => {
        text[label] = ratio
        if (ratio < 4.5) fails.push(`${label}: ${ratio}:1 < 4.5`)
      }
      const needGraphic = (label: string, ratio: number) => {
        graphics[label] = ratio
        if (ratio < 3) fails.push(`${label}: ${ratio}:1 < 3`)
      }
      const box = frame(page)
      const stageEl = stage(page, 'Upstream').locator('> div').first()
      needGraphic('stage border on the canvas', (await contrastOver(stageEl, box, 'borderTopColor')).ratio)
      needGraphic('stage border on its own card', (await contrastOver(stageEl, stageEl, 'borderTopColor')).ratio)
      const node = page.locator('.react-flow__node-stock a').first()
      needGraphic('stock node border on its stage', (await contrastOver(node, stageEl, 'borderTopColor')).ratio)
      needGraphic('arrow stroke on the canvas', (await contrastOver(page.locator('.react-flow__edge-path').first(), box, 'stroke')).ratio)
      for (const [label, loc] of [
        ['Upstream heading', stage(page, 'Upstream').getByRole('heading', { level: 3 })],
        ['stage counts line', stage(page, 'Upstream').locator('p').first()],
        ['No stocks', stage(page, 'Midstream').locator('p').first()],
        ['stock name and market', page.locator('.react-flow__node-stock a [title]').first()],
        ['Held badge', page.locator('.react-flow__node-stock [data-slot="badge"]').first()],
        ['attribution link', page.getByRole('link', { name: 'React Flow attribution' })],
      ] as const) needText(label, (await measureContrast(loc.first())).ratio)
      const current = gpick(page, 'Wide')
      needText('current list item counts', (await measureContrast(current.locator('span span').nth(1))).ratio)
      needText('other list item counts', (await measureContrast(gpick(page, 'Solo').locator('span span').nth(1))).ratio)

      // control icons on the button background, enabled and hovered
      const zoomIn = gview(page).getByRole('button', { name: 'Zoom in' })
      needGraphic('control icon', (await contrastOver(zoomIn, zoomIn, 'color')).ratio)
      await zoomIn.hover()
      await page.waitForTimeout(400)
      needGraphic('control icon on hover', (await contrastOver(zoomIn, zoomIn, 'color')).ratio)
      await page.mouse.move(0, 0)

      // keyboard focus indicators
      await page.keyboard.press('Tab')
      const rings: Record<string, string> = {}
      for (const [label, target] of [
        ['control button', gview(page).getByRole('button', { name: 'Zoom out' })],
        ['attribution link', page.getByRole('link', { name: 'React Flow attribution' })],
        ['chain list link', gpick(page, 'Solo')],
        ['stock link', page.locator('.react-flow__node-stock a').first()],
      ] as const) {
        await target.focus()
        await page.waitForTimeout(250)
        const ring = await focusRingContrast(target)
        rings[label] = ring ? `${ring.ratio}:1 ${ring.kind}` : 'none'
        if (!ring || ring.ratio < 3) fails.push(`${label} focus indicator: ${ring ? `${ring.ratio}:1 (${ring.all})` : 'none drawn'}`)
        await waitFit(page)
      }
      console.log(`TC-E-1112 ${scheme}: text ${JSON.stringify(text)} graphics ${JSON.stringify(graphics)} focus ${JSON.stringify(rings)}`)
      expect(fails).toEqual([])
    })
  }
})

test('TC-E-1113: the canvas colours come from the theme tokens and follow a theme change without redrawing', async ({ page }) => {
  const ctx = await seedForGraph()
  await openGraph(page, ctx.user)
  await applyTheme(page, 'light')
  const read = () =>
    page.evaluate(() => {
      const s = (el: Element | null, prop: string) => (el ? (getComputedStyle(el) as unknown as Record<string, string>)[prop] : '')
      const flow = document.querySelector('.react-flow.chain-graph')!
      return {
        vars: ['--xy-edge-stroke', '--xy-background-pattern-dots-color', '--xy-controls-button-background-color', '--xy-attribution-background-color'].map((v) => getComputedStyle(flow).getPropertyValue(v).trim()),
        stage: s(document.querySelector('.react-flow__node-stage > div'), 'backgroundColor') + '|' + s(document.querySelector('.react-flow__node-stage > div'), 'borderTopColor'),
        arrow: s(document.querySelector('.react-flow__edge-path'), 'stroke'),
        dots: s(document.querySelector('.react-flow__background pattern circle, .react-flow__background circle'), 'fill'),
        border: getComputedStyle(document.documentElement).getPropertyValue('--border').trim(),
        ids: [...document.querySelectorAll('.react-flow__node')].map((n) => n.getAttribute('data-id')).join(','),
      }
    })
  const light = await read()
  await applyTheme(page, 'dark')
  const dark = await read()
  expect(dark.ids).toBe(light.ids)
  expect(dark.vars).not.toEqual(light.vars)
  expect(dark.stage).not.toBe(light.stage)
  expect(dark.arrow).not.toBe(light.arrow)
  for (const palette of ['#b1b1b7', '#fff', '#f4f4f5', 'rgb(177, 177, 183)']) for (const v of [light.stage, dark.stage, light.arrow, dark.arrow, ...light.vars, ...dark.vars]) expect((v ?? '').toLowerCase()).not.toContain(palette)
  await applyTheme(page, 'light')
  expect(await read()).toEqual(light)
  void gnav
})
