import Axe from './lib/axe.ts'
import { expect, test, type Page } from '@playwright/test'
import { switchInPlace } from './lib/i18n.ts'
import { enter, enterHc, enterTl, enterVc, HC_STATES, seedForChains, seedForHoldings, seedForScreens, seedForTheses, STATES, TL_STATES, VC_STATES, type Ctx, type HcCtx, type TlCtx, type VcCtx } from './lib/states.ts'
import { apiAs, newUser, openSignedIn, settled, toast, us } from './lib/sl.ts'
import { stateTests } from './lib/state-tests.ts'
import { openGraph, seedVcgD } from './lib/vcg.ts'
import { expectScheme, pickTheme, tokenColour } from './lib/ut.ts'

// ui-theme v1.0 T-005 (TC-E-1860, 1866). The colour-contrast rule is left out by the owner's decision of 2026-12-07
// (lib/axe.ts), so these walkers check every other rule in Dark and the colours the app really draws. A wrong locator
// should fail in seconds.
test.use({ locale: 'en-US', colorScheme: 'light', actionTimeout: 15_000 })

const TRIGGER = '[aria-label="Account menu"], [aria-label="เมนูบัญชี"]'

async function expectNoViolations(page: Page, name: string) {
  const result = await new Axe({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude(TRIGGER).analyze()
  const found = result.violations.map((v) => `${name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)
  expect(found, 'axe violations').toEqual([])
  await expectScheme(page, 'dark')
}

/** Dark through the real switch: sign in, open the account menu, pick Dark; the state's own navigation then loads Dark from the stored choice. */
async function darkThroughSwitch(page: Page, user: { email: string; password?: string }) {
  await openSignedIn(page, user, '/stocks')
  await settled(page)
  await pickTheme(page, 'Dark', { close: true })
  await expectScheme(page, 'dark')
}

const isDeleteConfirm = (name: string) => /confirm$|delete-dialog/.test(name)

test.describe('axe on every state in Dark chosen through the switch', () => {
  stateTests({
    id: 'TC-E-1860',
    title: 'stock lists state has no axe violation in Dark through the real switch',
    states: STATES,
    variants: ['dark', 'dark in Thai'],
    seed: async () => ({ ...(await seedForScreens()), empty: await newUser('e2e-ut-a11y-empty') }) as Ctx,
    enter: async (page, state, ctx: Ctx, variant) => {
      await page.setViewportSize(/^(stock-new-|import-step)/.test(state.name) ? { width: 1280, height: 2600 } : { width: 1280, height: 720 })
      await darkThroughSwitch(page, state.empty ? ctx.empty : ctx.user)
      await enter(page, state, ctx)
      if (variant === 'dark in Thai') await switchInPlace(page, 'th')
    },
    check: async (page, state) => expectNoViolations(page, state.name),
  })

  stateTests({
    id: 'TC-E-1860',
    title: 'holdings and concentration state has no axe violation in Dark through the real switch',
    states: HC_STATES,
    seed: seedForHoldings,
    enter: async (page, state, ctx: HcCtx) => {
      await page.setViewportSize(/^(stock-new-|stock-edit)/.test(state.name) ? { width: 1280, height: 2600 } : { width: 1280, height: 800 })
      await darkThroughSwitch(page, ctx.user)
      await enterHc(page, state, ctx)
    },
    check: async (page, state) => expectNoViolations(page, state.name),
  })

  stateTests({
    id: 'TC-E-1860',
    title: 'thesis log state has no axe violation in Dark through the real switch',
    states: TL_STATES,
    seed: seedForTheses,
    enter: async (page, state, ctx: TlCtx) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await darkThroughSwitch(page, ctx.user)
      await enterTl(page, state, ctx)
    },
    check: async (page, state) => expectNoViolations(page, state.name),
  })

  stateTests({
    id: 'TC-E-1860',
    title: 'value chains state has no axe violation in Dark through the real switch',
    states: VC_STATES,
    seed: seedForChains,
    enter: async (page, state, ctx: VcCtx) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await darkThroughSwitch(page, ctx.user)
      await enterVc(page, state, ctx)
    },
    check: async (page, state) => expectNoViolations(page, state.name),
  })
})

test.describe('what is really drawn in Dark', () => {
  test('TC-E-1866: the graph, menu, sheet, toast and native controls use the dark tokens', async ({ page }) => {
    test.setTimeout(120_000)
    const { user } = await seedVcgD()
    await openGraph(page, user)
    const lightPage = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    const lightCanvas = await page.locator('.react-flow').evaluate((el) => getComputedStyle(el).getPropertyValue('--xy-background-color-default') || getComputedStyle(el).backgroundColor)
    await pickTheme(page, 'Dark', { close: true })
    await expectScheme(page, 'dark')
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

    const background = await tokenColour(page, '--background')
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(background)
    expect(background).not.toBe(lightPage)
    const flow = page.locator('.react-flow')
    await expect(flow).toHaveClass(/\bdark\b/)
    expect(await flow.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(lightCanvas)
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark')

    await page.getByRole('button', { name: 'Account menu' }).click()
    const popover = await tokenColour(page, '--popover')
    expect(await page.getByRole('menu').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(popover)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toBeHidden()

    await page.route('**/api/settings', (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{"code":"internal"}' }) : route.fallback()))
    await pickTheme(page, 'System', { close: true })
    await pickTheme(page, 'Dark', { close: true })
    await expect(toast(page, /Couldn't save your theme/).first()).toBeVisible()
    await expect(page.locator('[data-sonner-toaster]').first()).toHaveAttribute('data-sonner-theme', 'dark')
  })

  test('TC-E-1866: the filter sheet is drawn on the dark popover surface', async ({ page }) => {
    const user = await newUser('e2e-ut-surfaces')
    await (await apiAs(user)).stock(us('AAA'))
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    await pickTheme(page, 'Dark', { close: true })
    await page.getByRole('button', { name: /^Filters/ }).click()
    const sheet = page.locator('[data-slot="sheet-content"]')
    await expect(sheet).toBeVisible()
    expect(await sheet.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await tokenColour(page, '--popover'))
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
  })
})
