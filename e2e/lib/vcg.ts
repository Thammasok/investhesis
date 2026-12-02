import { expect, type Locator, type Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, th, us, type Api, type TestUser } from './sl.ts'
import { seedChainsDataset } from './vc.ts'

export { seedChainsDataset }
export type VcgSeed = { user: TestUser; api: Api }

const thb = (shares: string | null, cost: string | null) => ({ holding: { shares, averageCost: cost, costCurrency: 'THB' } })
const chain = (valueChain: string, valueChainPosition: string) => ({ valueChain, valueChainPosition })

/** Dataset VCG-D (layout edges) next to nothing else, or added to an existing user. */
export async function seedVcgD(user?: TestUser): Promise<VcgSeed> {
  const owner = user ?? (await newUser('e2e-vcg-d'))
  const api = await apiAs(owner)
  const t = (ticker: string, c: string, pos: string, extra: Record<string, unknown> = {}) => api.stock(th(ticker, { name: `${ticker} Co`, ...chain(c, pos), ...extra }))
  await t('W1', 'Wide', 'Upstream')
  await t('I1', 'Wide', 'Integrated', thb('1', '500.00'))
  await t('I2', 'Wide', 'Integrated', thb('1', '900.00'))
  await t('I3', 'Wide', 'Integrated', thb(null, null))
  for (const n of [4, 5, 6, 7]) await t(`I${n}`, 'Wide', 'Integrated')
  await t('N1', 'Wide', 'None', thb('1', '80000.00'))
  await t('N2', 'Wide', 'None')
  await t('U1', 'Unplaced', 'None')
  await t('U2', 'Unplaced', 'None')
  await t('S1', 'Solo', 'Downstream')
  return { user: owner, api }
}

/** Dataset VCG-E: "Big Chain" with 60 stocks in Midstream (B01..B60, the first twenty held) plus one Upstream; small chains so the list scrolls. */
export async function seedVcgE(user?: TestUser, stages = 60): Promise<VcgSeed> {
  const owner = user ?? (await newUser('e2e-vcg-e'))
  const api = await apiAs(owner)
  const bodies = [
    th('BUP', { name: 'Big upstream', ...chain('Big Chain', 'Upstream') }),
    ...Array.from({ length: stages }, (_, i) => {
      const n = String(i + 1).padStart(2, '0')
      return th(`B${n}`, { name: `Big ${n}`, ...chain('Big Chain', 'Midstream'), ...(i < 20 ? thb('10', `${i + 10}.00`) : {}) })
    }),
    ...Array.from({ length: 12 }, (_, i) => th(`SM${i}`, { name: `Small ${i}`, ...chain(`Small ${String(i + 1).padStart(2, '0')}`, 'Upstream') })),
  ]
  for (let i = 0; i < bodies.length; i += 20) await Promise.all(bodies.slice(i, i + 20).map((b) => api.stock(b)))
  return { user: owner, api }
}

/** Dataset VCG-F: names and URL safety. */
export const VCG_F_NAMES = {
  thai: 'น้ำมัน',
  thaiNfkd: 'น้ำมัน'.normalize('NFKD'),
  markup: '<img src=x onerror=alert(1)>',
  awkward: 'A&B/C?d=e#f%20+g',
  emoji: '\u{1F600}'.repeat(60),
  word: 'w'.repeat(60),
  turkish: 'İstanbul Oil',
}
export async function seedVcgF(user?: TestUser): Promise<VcgSeed> {
  const owner = user ?? (await newUser('e2e-vcg-f'))
  const api = await apiAs(owner)
  let i = 0
  for (const name of Object.values(VCG_F_NAMES)) await api.stock(us(`F${i++}`, { name: 'The Very Long Company Name Public Company Limited (Thailand)', ...chain(name, 'Upstream') }))
  await api.stock(us('FB', { name: '<b>bold</b>', ...chain(VCG_F_NAMES.markup, 'Midstream') }))
  return { user: owner, api }
}

export const gview = (page: Page) => page.getByRole('region', { name: /^Graph of / })
export const gnav = (page: Page) => page.getByRole('navigation', { name: 'Chains' })
export const gpick = (page: Page, title: string | RegExp) => gnav(page).getByRole('link', { name: typeof title === 'string' ? new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) : title })
export const stage = (page: Page, name: string | RegExp): Locator =>
  page.locator('.react-flow__node-stage').filter({ has: page.getByRole('heading', typeof name === 'string' ? { level: 3, name, exact: true } : { level: 3, name }) })
export const stockNode = (page: Page, ticker: string): Locator => page.locator('.react-flow__node-stock').filter({ has: page.locator(`a[href$="/stocks/"], a`).filter({ hasText: new RegExp(`^${ticker}\\b`) }) }).first()
export const stockLink = (page: Page, ticker: string): Locator => gview(page).getByRole('link', { name: new RegExp(`^${ticker} `) }).first()
export const viewMode = (page: Page, name: 'Lanes' | 'Graph') => page.getByRole('group', { name: 'View' }).getByRole('button', { name })

/** The zoom of the React Flow viewport. */
export const scaleOf = (page: Page) =>
  page.evaluate(() => {
    const t = document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform ?? ''
    return Number(/scale\(([\d.]+)\)/.exec(t)?.[1] ?? NaN)
  })
export const transformOf = (page: Page) => page.evaluate(() => document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform ?? '')

/** Opens `/chains?view=graph...` signed in and waits until the canvas has drawn and settled. */
export async function openGraph(page: Page, user: { email: string; password?: string }, query = '') {
  await openSignedIn(page, user, `/chains?view=graph${query}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Value chains' })).toBeVisible()
  await expect(gview(page)).toBeVisible()
  await expect(page.locator('.react-flow__node').first()).toBeVisible()
  await settled(page)
  await waitFit(page)
}

/** Waits until the viewport transform stops changing (the fit animation is 200 ms). */
export async function waitFit(page: Page) {
  let last = ''
  let same = 0
  for (let i = 0; i < 60 && same < 4; i++) {
    const now = await transformOf(page)
    same = now === last && now !== '' ? same + 1 : 0
    last = now
    await page.waitForTimeout(60)
  }
}

/** The `(x, y)` page pixels of a locator's box, or throws. */
export async function box(l: Locator) {
  const b = await l.boundingBox()
  if (!b) throw new Error('no box')
  return b
}

/** True when `inner` lies entirely inside `outer` (a pixel of slack). */
export const inside = (inner: { x: number; y: number; width: number; height: number }, outer: { x: number; y: number; width: number; height: number }, slack = 1) =>
  inner.x >= outer.x - slack && inner.y >= outer.y - slack && inner.x + inner.width <= outer.x + outer.width + slack && inner.y + inner.height <= outer.y + outer.height + slack

/** The canvas box (the bordered frame around the canvas). */
export const frame = (page: Page) => gview(page).locator('xpath=..')

/** Figures of a chain as text: stage name -> counts line, read from either view. */
export const stageFigures = (root: Locator): Promise<Record<string, string>> =>
  root.evaluate((el) => {
    const out: Record<string, string> = {}
    for (const h of Array.from(el.querySelectorAll('h3'))) {
      // In Lanes the heading shares a row with the area's [+], so the counts line is one level up.
      let box = h.parentElement
      if (box && !box.querySelector('p')) box = box.parentElement
      out[h.textContent ?? ''] = (box?.querySelector('p')?.textContent ?? '').trim()
    }
    return out
  })
/** Stock id -> value text of every stock link under `root`. */
export const stockValues = (root: Locator): Promise<Record<string, string | null>> =>
  root.evaluate((el) =>
    Object.fromEntries(
      Array.from(el.querySelectorAll<HTMLAnchorElement>('a[href^="/stocks/"]'))
        .filter((a) => !(a.getAttribute('href') ?? '').endsWith('/edit'))
        .map((a) => [(a.getAttribute('href') ?? '').replace('/stocks/', ''), /฿[\d,]+\.\d\d/.exec(a.textContent ?? '')?.[0] ?? null]),
    ),
  )

/** Contrast of `fg`'s computed `property` over the effective background of `bgEl` (every translucent layer composited over its parent). */
export async function contrastOver(fg: Locator, bgEl: Locator, property: 'color' | 'borderTopColor' | 'stroke' | 'outlineColor' = 'color'): Promise<{ ratio: number; fg: string; bg: string }> {
  const bgHandle = await bgEl.elementHandle()
  if (!bgHandle) throw new Error('no background element')
  return fg.evaluate(
    (el, [prop, bgNode]) => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      const rgba = (css: string): number[] => {
        ctx.clearRect(0, 0, 1, 1)
        ctx.fillStyle = '#000'
        ctx.fillStyle = css
        ctx.fillRect(0, 0, 1, 1)
        const d = ctx.getImageData(0, 0, 1, 1).data
        return [d[0]!, d[1]!, d[2]!, d[3]! / 255]
      }
      const over = (top: number[], below: number[]) => {
        const a = top[3]! + below[3]! * (1 - top[3]!)
        const c = (i: number) => (a === 0 ? 0 : (top[i]! * top[3]! + below[i]! * below[3]! * (1 - top[3]!)) / a)
        return [c(0), c(1), c(2), a]
      }
      const layers: number[][] = []
      for (let n: Element | null = bgNode as Element; n; n = n.parentElement) layers.push(rgba(getComputedStyle(n).backgroundColor))
      let bg: number[] = [255, 255, 255, 1]
      for (const l of layers.reverse()) bg = over(l, bg)
      const fgc = over(rgba((getComputedStyle(el) as unknown as Record<string, string>)[prop as string]!), bg)
      const lum = (c: number[]) => {
        const f = (v: number) => {
          const x = v / 255
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!)
      }
      const [hi, lo] = [Math.max(lum(fgc), lum(bg)), Math.min(lum(fgc), lum(bg))]
      const hex = (c: number[]) => `rgb(${c.slice(0, 3).map(Math.round).join(',')})`
      return { ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100, fg: hex(fgc), bg: hex(bg) }
    },
    [property, bgHandle] as [string, unknown],
  )
}

/** URLs of the canvas chunk in the dev server (React Flow, the canvas, its nodes and CSS). Also matches a build's `chain-graph-<hash>.js|css`. */
export const CHUNK_URL = /graph\/(chain-graph\.(tsx|css)|stage-group-node|stock-node)|xyflow|chain-graph-[\w-]+\.(js|css)/i

/**
 * `applyScheme` of hc.ts, then every running CSS transition to its end. `applyScheme` waits only for the colours of `body`,
 * which do not transition, so an element with `transition-all` (150 ms) can still be mid-fade when it returns (the cause of
 * the TC-E-1010 flake). Measuring contrast after this is read from final colours.
 */
export async function applyTheme(page: Page, scheme: 'light' | 'dark') {
  const { applyScheme } = await import('./hc.ts')
  await applyScheme(page, scheme)
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime ?? 0)).map((a) => a.finished.catch(() => undefined)))
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  })
}
