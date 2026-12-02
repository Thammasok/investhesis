import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { focusRingContrast, measureContrast } from './lib/contrast.ts'
import { applyScheme, SCHEMES, type Scheme } from './lib/hc.ts'
import { pickLanguage, pressToggle, switchInPlace, userWithLanguage, type Lng } from './lib/i18n.ts'
import { enter, enterHc, enterTl, enterVc, HC_STATES, seedForHoldings, seedForScreens, seedForTheses, seedForChains, STATES, TL_STATES, VC_STATES, type Ctx, type HcCtx, type TlCtx, type VcCtx } from './lib/states.ts'
import { apiAs, newUser, openSignedIn, settled, us } from './lib/sl.ts'

// i18n v2.0 T-008 (TC-E-1009, 1010). The existing state walkers build each state in English; the Thai walk then
// re-words the page in place, so dialogs, errors and open menus are checked in Thai without a second set of selectors.
// A wrong locator should fail in seconds, not wait out the test timeout.
test.use({ locale: 'en-US', actionTimeout: 15_000 })

const TRIGGER = '[aria-label="เมนูบัญชี"]'
type Seen = { id: string; nodes: { target: unknown[]; html: string }[] }
const describeNode = (name: string, v: Seen & { nodes: { any: { data?: unknown }[] }[] }) =>
  `${name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')} ${JSON.stringify(v.nodes[0]?.any[0]?.data ?? {})}`

/** Axe on the page as it is, the account-menu trigger left out (finding F-5 of the stock-lists report, as in every earlier slice). */
async function scan(page: Page, name: string, overlay: boolean, knownF2: (v: Seen) => boolean = () => false) {
  const findings: string[] = []
  const unresolved: string[] = []
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude(TRIGGER).analyze()
  for (const v of result.violations.filter((v) => !knownF2(v as unknown as Seen))) findings.push(describeNode(name, v as never))
  const undecided = overlay
    ? (await new AxeBuilder({ page }).withTags(['wcag2aa']).include('[data-slot="dialog-content"], [data-slot="alert-dialog-content"], [data-slot="sheet-content"], [data-slot="popover-content"]').analyze()).incomplete
    : result.incomplete
  for (const v of undecided.filter((i) => i.id === 'color-contrast')) for (const n of v.nodes) unresolved.push(`${name}: ${n.target.join(' ')}`)
  const ids = await page.evaluate(() => {
    const all = [...document.querySelectorAll('[id]')].map((e) => e.id)
    return all.filter((id, i) => all.indexOf(id) !== i)
  })
  if (ids.length > 0) findings.push(`${name}: duplicate ids ${ids.join(', ')}`)
  const lang = await page.evaluate(() => [...document.querySelectorAll('[lang]')].map((e) => e.getAttribute('lang')))
  if (lang.some((l) => l !== 'th' && l !== 'en')) findings.push(`${name}: invalid lang ${lang.join(',')}`)
  return { findings, unresolved }
}

const isDeleteConfirm = (v: Seen) => v.nodes.every((n) => n.html.includes('data-slot="alert-dialog-action"') || n.target.join(' ').includes('bg-destructive'))

test.describe('axe on every state in Thai', () => {
  test.afterEach(async ({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

  describe_('stock lists', async () => ({ ctx: { ...(await seedForScreens()), empty: await newUser('e2e-i18n-a11y-empty') } as Ctx }), STATES, async (page, state, ctx: Ctx) => {
    await page.setViewportSize(/^(stock-new-|import-step)/.test(state.name) ? { width: 1280, height: 2600 } : { width: 1280, height: 720 })
    await enter(page, state, ctx)
  }, (scheme, name) => (v) => scheme === 'light' && /delete-dialog/.test(name) && v.id === 'color-contrast' && isDeleteConfirm(v), /dialog|popover|^stock-new-|^import-step/)

  describe_('holdings and concentration', async () => ({ ctx: await seedForHoldings() }), HC_STATES, async (page, state, ctx: HcCtx) => {
    await page.setViewportSize(/^(stock-new-|stock-edit)/.test(state.name) ? { width: 1280, height: 2600 } : { width: 1280, height: 800 })
    await enterHc(page, state, ctx)
  }, () => () => false, /dialog|^stock-new-/)

  describe_('thesis log', async () => ({ ctx: await seedForTheses() }), TL_STATES, async (page, state, ctx: TlCtx) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await enterTl(page, state, ctx)
  }, (scheme, name) => (v) => scheme === 'light' && /confirm$/.test(name) && v.id === 'color-contrast' && v.nodes.every((n) => n.target.join(' ').includes('bg-destructive')), /dialog|confirm/)

  describe_('value chains', async () => ({ ctx: await seedForChains() }), VC_STATES, async (page, state, ctx: VcCtx) => {
    await enterVc(page, state, ctx)
  }, () => () => false, /dialog|sheet/)

  test('TC-E-1009: the auth pages and their language toggle have no violation in Thai in light and dark', async ({ page }) => {
    test.setTimeout(240_000)
    const findings: string[] = []
    for (const scheme of SCHEMES) {
      for (const path of ['/auth/sign-in', '/auth/forgot-password', '/auth/check-email', '/auth/link-expired', '/auth/reset-password', '/auth/nowhere']) {
        await page.goto(path)
        await pressToggle(page, 'ไทย')
        await applyScheme(page, scheme)
        findings.push(...(await scan(page, `${path} ${scheme}`, false)).findings)
        await page.evaluate(() => localStorage.setItem('investhesis.language', 'en'))
      }
    }
    expect(findings).toEqual([])
  })

  async function menuAxe(page: Page, lng: 'th' | 'en', skipSummary: boolean) {
    const { user } = await userWithLanguage(null)
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    await switchInPlace(page, lng)
    await page.getByRole('button', { name: lng === 'th' ? 'เมนูบัญชี' : 'Account menu' }).click()
    const menu = page.getByRole('menu')
    await expect(menu).toHaveAttribute('data-state', 'open')
    // Axe reads computed colours, so it must not run while the menu still fades and zooms in: wait for every
    // animation on the menu and inside it to finish.
    await menu.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)))
    let axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).include('[role="menu"]')
    // The signed-in user's summary (avatar initials) is not part of the Language group.
    if (skipSummary) axe = axe.exclude('[data-slot="avatar"]')
    const result = await axe.analyze()
    return result.violations.map((v) => describeNode(`menu ${lng}`, v as never))
  }

  for (const lng of ['th', 'en'] as const) {
    test(`TC-E-1009 (proposed): with the account menu open the Language group adds no violation in ${lng}`, async ({ page }) => {
      expect(await menuAxe(page, lng, true)).toEqual([])
    })
    test(`TC-E-1009: the open account menu, avatar initials included, has no axe violation in ${lng}`, async ({ page }) => {
      expect(await menuAxe(page, lng, false)).toEqual([])
    })
  }
})

/** One test per scheme: build each state in English, re-word it in Thai, run axe. */
function describe_<C, S extends { name: string }>(
  label: string,
  seed: () => Promise<{ ctx: C }>,
  states: S[],
  enterState: (page: Page, state: S, ctx: C) => Promise<void>,
  known: (scheme: Scheme, name: string) => (v: Seen) => boolean,
  overlayPattern: RegExp,
) {
  test.describe(label, () => {
    let ctx: C
    test.beforeAll(async () => {
      ctx = (await seed()).ctx
    })
    for (const scheme of SCHEMES) {
      test(`TC-E-1009: no axe violation on any ${label} state in Thai in ${scheme} mode`, async ({ page }) => {
        test.setTimeout(420_000)
        const findings: string[] = []
        const unresolved: string[] = []
        for (const state of states) {
          await enterState(page, state, ctx)
          await switchInPlace(page, 'th')
          await applyScheme(page, scheme)
          const r = await scan(page, state.name, overlayPattern.test(state.name), known(scheme, state.name))
          findings.push(...r.findings)
          unresolved.push(...r.unresolved)
        }
        expect(findings).toEqual([])
        expect(unresolved).toEqual([])
      })
    }
  })
}

test.describe('contrast does not depend on the language', () => {
  const ratio = async (loc: ReturnType<Page['locator']>, property: 'color' | 'borderTopColor' = 'color') => (await measureContrast(loc.first(), property)).ratio

  async function measure(page: Page, scheme: Scheme, lng: Lng, ctx: { crowded: { email: string } }) {
    const out: Record<string, number> = {}
    // The toggle, pressed and unpressed, on the sign-in page.
    await page.context().clearCookies()
    await page.goto('/auth/sign-in')
    await page.evaluate(() => localStorage.clear())
    await page.goto('/auth/sign-in')
    await pressToggle(page, lng === 'th' ? 'ไทย' : 'English')
    await applyScheme(page, scheme)
    const group = page.getByRole('radiogroup')
    out['toggle pressed'] = await ratio(group.locator('[aria-checked="true"]'))
    out['toggle unpressed'] = await ratio(group.locator('[aria-checked="false"]'))
    // Reach the toggle by keyboard so the browser shows its focus-visible ring.
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(group.locator('[aria-checked="true"]')).toBeFocused()
    // The ring fades in with a transition: read it once it is there and has stopped changing.
    await expect.poll(async () => (await focusRingContrast(page.locator(':focus')))?.ratio ?? 0, { timeout: 5000 }).toBeGreaterThan(0)
    let ring = (await focusRingContrast(page.locator(':focus')))?.ratio ?? 0
    for (let i = 0; i < 8; i++) {
      await page.evaluate(() => new Promise<void>((done) => { let n = 0; const tick = () => (++n >= 20 ? done() : requestAnimationFrame(tick)); tick() }))
      const again = (await focusRingContrast(page.locator(':focus')))?.ratio ?? 0
      const same = again === ring
      ring = again
      if (same) break
    }
    out['toggle focus ring'] = ring

    // The account menu: the checked radio and a highlighted item.
    await openAs(page, ctx.crowded, '/stocks')
    await switchInPlace(page, lng)
    await applyScheme(page, scheme)
    await page.getByRole('button', { name: lng === 'th' ? 'เมนูบัญชี' : 'Account menu' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    out['menu radio checked'] = await ratio(page.getByRole('menuitemradio', { checked: true }))
    await page.keyboard.press('ArrowDown')
    out['menu item highlighted'] = await ratio(page.locator('[role="menu"] [data-highlighted]'))
    await page.keyboard.press('Escape')

    // The over-threshold badge and the Thai or English error text.
    await page.goto('/concentration?lens=gicsSector')
    await settled(page)
    await applyScheme(page, scheme)
    const badge = page.locator('[data-slot="badge"]').filter({ hasText: lng === 'th' ? /^เกิน/ : /^Over/ })
    await expect(badge.first()).toBeVisible()
    out['over badge text'] = await ratio(badge)
    out['over badge border'] = await ratio(badge, 'borderTopColor')
    await page.goto('/stocks/new')
    await settled(page)
    await applyScheme(page, scheme)
    await page.getByRole('button', { name: lng === 'th' ? 'บันทึกหุ้น' : 'Save stock' }).click()
    out['field error text'] = await ratio(page.locator('#stock-ticker-error'))

    // The "Not set" option of the Filters sheet (italic, last).
    await page.goto('/stocks')
    await settled(page)
    await page.getByRole('button', { name: /^(Filters|ตัวกรอง)/ }).click()
    for (let i = 0; i < 30 && (await page.getByRole('dialog').getByRole('button', { expanded: false }).count()) > 0; i++) await page.getByRole('dialog').getByRole('button', { expanded: false }).first().click()
    await applyScheme(page, scheme)
    // The pointer rests in a corner, so no row is hovered in one language and not in the other.
    await page.mouse.move(2, 2)
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    const notSet = page.getByRole('dialog').getByText(lng === 'th' ? 'ไม่ระบุ' : 'Not set', { exact: true })
    await expect(notSet.first()).toBeVisible()
    out['not set option'] = await ratio(notSet)
    await page.keyboard.press('Escape')
    return out
  }

  async function openAs(page: Page, user: { email: string }, path: string) {
    await openSignedIn(page, user, path)
    await settled(page)
  }

  for (const scheme of SCHEMES) {
    test(`TC-E-1010: pressed and unpressed toggle, menu radios, over badge, errors and Not set meet AA in ${scheme} mode, with the same figures in Thai and English`, async ({ page }) => {
      test.setTimeout(240_000)
      const crowded = await newUser('e2e-i18n-contrast')
      const api = await apiAs(crowded)
      for (const t of ['A1', 'A2', 'A3']) await api.stock(us(t, { gicsSector: 'Energy' }))
      await api.stock(us('B1'))
      const ctx = { crowded }
      const en = await measure(page, scheme, 'en', ctx)
      const th = await measure(page, scheme, 'th', ctx)

      for (const [name, value] of Object.entries(th)) {
        const min = /border|ring/.test(name) ? 3 : 4.5
        expect(value, `${name} in Thai`).toBeGreaterThanOrEqual(min)
        expect(en[name] ?? 0, `${name} in English`).toBeGreaterThanOrEqual(min)
        expect(Math.abs(value - (en[name] ?? 0)), `${name}: Thai ${value.toFixed(2)} vs English ${(en[name] ?? 0).toFixed(2)}`).toBeLessThan(0.05)
      }
    })
  }

  test('TC-E-1010: the Retry action of the failed-save toast meets AA in both themes and languages', async ({ page }) => {
    test.setTimeout(150_000)
    const { user } = await userWithLanguage(null)
    const results: string[] = []
    for (const scheme of SCHEMES) {
      for (const lng of ['th', 'en'] as const) {
        await openSignedIn(page, user, '/stocks')
        await settled(page)
        await page.evaluate((v) => localStorage.setItem('investhesis.language', v), lng === 'th' ? 'en' : 'th')
        await page.route('**/api/settings', (route) => (route.request().method() === 'PATCH' ? route.abort('failed') : route.continue()))
        await page.reload()
        await settled(page)
        await applyScheme(page, scheme)
        await pickLanguage(page, lng === 'th' ? 'ไทย' : 'English')
        const action = page.locator('[data-sonner-toast] button').first()
        await expect(action).toBeVisible()
        const r = await measureContrast(action)
        if (r.ratio < 4.5) results.push(`${scheme} ${lng}: ${r.ratio.toFixed(2)}`)
        await page.unroute('**/api/settings')
      }
    }
    expect(results).toEqual([])
  })
})
