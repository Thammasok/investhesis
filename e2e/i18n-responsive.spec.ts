import { expect, test, type Page } from '@playwright/test'
import { pressToggle, switchInPlace, userWithLanguage } from './lib/i18n.ts'
import { enter, enterHc, enterTl, enterVc, HC_STATES, seedForChains, seedForHoldings, seedForScreens, seedForTheses, STATES, TL_STATES, VC_STATES, type Ctx } from './lib/states.ts'
import { newUser, noHorizontalScroll, openSignedIn, settled, us } from './lib/sl.ts'
import { stateTests } from './lib/state-tests.ts'

// i18n v2.0 T-008 (TC-E-1011, 1012, 1019). Thai at 360 px: no sideways scroll, no clipped text, no clipped tone marks.
// A wrong locator should fail in seconds, not wait out the test timeout.
test.use({ locale: 'en-US', actionTimeout: 15_000 })

const PHONE = { width: 360, height: 740 }

type Clip = { where: string; why: string }

/** Elements that clip (truncate, line-clamp, overflow-hidden) must show their text, and no Thai glyph may leave its box. */
async function clipped(page: Page): Promise<Clip[]> {
  return page.evaluate(() => {
    const out: { where: string; why: string }[] = []
    const name = (el: Element) => `${el.tagName.toLowerCase()}[${(el.getAttribute('data-slot') ?? String(el.className).split(' ')[0] ?? '').slice(0, 40)}] "${(el.textContent ?? '').trim().slice(0, 30)}"`
    const thai = /[฀-๿]/
    const canvas = document.createElement('canvas').getContext('2d')!
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (el.closest('[aria-hidden="true"], [data-sonner-toaster]')) continue
      const style = getComputedStyle(el)
      const clips = style.overflow === 'hidden' || style.overflowX === 'hidden' || style.textOverflow === 'ellipsis' || /line-clamp/.test(String(el.className))
      const text = (el.textContent ?? '').trim()
      const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '')
      // A visually hidden element (sr-only, 1px) clips on purpose.
      if (!clips || !own || el.clientHeight < 2 || el.getBoundingClientRect().height < 2) continue
      const oneLine = style.whiteSpace === 'nowrap' && style.textOverflow === 'ellipsis'
      // A tall box that holds more than its height is clipped, unless it is a one-line ellipsis text (the full name is elsewhere).
      if (!oneLine && el.scrollHeight > el.clientHeight + 1) out.push({ where: name(el), why: `scrollHeight ${el.scrollHeight} > clientHeight ${el.clientHeight}` })
      if (thai.test(text)) {
        // Ink of the Thai text with its tone marks, against the box that clips it.
        canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
        const m = canvas.measureText(text)
        const ink = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
        // Only the element's own visible text nodes (an sr-only child is positioned elsewhere on purpose).
        const range = document.createRange()
        const rects = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '').map((n) => {
          range.selectNodeContents(n)
          return range.getBoundingClientRect()
        })
        const r = { top: Math.min(...rects.map((x) => x.top)), bottom: Math.max(...rects.map((x) => x.bottom)) }
        const box = el.getBoundingClientRect()
        if (style.overflow === 'hidden' && (r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5)) out.push({ where: name(el), why: `text box ${Math.round(r.top)}..${Math.round(r.bottom)} leaves ${Math.round(box.top)}..${Math.round(box.bottom)}` })
        if (style.overflow === 'hidden' && ink > el.clientHeight + 0.5) out.push({ where: name(el), why: `ink ${ink.toFixed(1)} > clientHeight ${el.clientHeight}` })
      }
    }
    return out
  })
}

async function checkPage(page: Page, name: string, problems: string[]) {
  if (!(await noHorizontalScroll(page))) problems.push(`${name}: page scrolls sideways`)
  // Like `overflowing`, but an element inside a box that scrolls sideways by design is not the page's overflow.
  const past = await page.evaluate(() => {
    const limit = window.innerWidth
    const inScroller = (el: Element) => {
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        const o = getComputedStyle(n).overflowX
        if ((o === 'auto' || o === 'scroll' || o === 'hidden') && n.getBoundingClientRect().right <= limit + 1) return true
      }
      return false
    }
    return [...document.querySelectorAll('body *')]
      .filter((el) => {
        if (el.closest('[data-sonner-toaster], [aria-hidden="true"]')) return false
        const box = el.getBoundingClientRect()
        return box.width > 0 && box.height > 0 && getComputedStyle(el).position !== 'fixed' && box.right > limit + 1 && !inScroller(el)
      })
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} right=${Math.round(el.getBoundingClientRect().right)}`)
  })
  if (past.length > 0) problems.push(`${name}: ${past.slice(0, 3).join(' | ')}`)
  for (const c of await clipped(page)) problems.push(`${name}: ${c.where} ${c.why}`)
}

test.describe('Thai at 360 px', () => {
  test.use({ viewport: PHONE, hasTouch: true })
  test.afterEach(async ({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

  // One test per state (test-speed T-007): the state is built in English, then re-worded in Thai and measured.
  const phoneCheck = (prefix: string) => async (page: Page, state: { name: string }) => {
    const problems: string[] = []
    await checkPage(page, `${prefix}${state.name}`, problems)
    expect(problems).toEqual([])
  }

  stateTests({
    id: 'TC-E-1011',
    title: 'a stock-lists state has no overflow and no clipped text in Thai',
    states: STATES,
    seed: async (): Promise<Ctx> => ({ ...(await seedForScreens()), empty: await newUser('e2e-i18n-rs-empty') }),
    enter: async (page, state, ctx) => {
      await enter(page, state, ctx)
      await switchInPlace(page, 'th')
    },
    check: phoneCheck(''),
  })

  stateTests({
    id: 'TC-E-1011',
    title: 'a holdings state has no overflow and no clipped text in Thai',
    states: HC_STATES,
    seed: seedForHoldings,
    enter: async (page, state, ctx) => {
      await enterHc(page, state, ctx)
      await switchInPlace(page, 'th')
    },
    check: phoneCheck('hc '),
  })

  stateTests({
    id: 'TC-E-1011',
    title: 'a thesis state has no overflow and no clipped text in Thai',
    states: TL_STATES,
    seed: seedForTheses,
    enter: async (page, state, ctx) => {
      await enterTl(page, state, ctx)
      await switchInPlace(page, 'th')
    },
    check: phoneCheck('tl '),
  })

  stateTests({
    id: 'TC-E-1011',
    title: 'a value chain state has no overflow and no clipped text in Thai',
    states: VC_STATES,
    seed: seedForChains,
    enter: async (page, state, ctx) => {
      await enterVc(page, state, ctx)
      await page.setViewportSize(PHONE)
      await switchInPlace(page, 'th')
    },
    check: phoneCheck('vc '),
  })

  test('TC-E-1011: the auth pages keep the brand and the toggle on one line and fit the phone', async ({ page }) => {
    const problems: string[] = []
    for (const path of ['/auth/sign-in', '/auth/forgot-password', '/auth/check-email', '/auth/link-expired', '/auth/reset-password', '/auth/nowhere']) {
      await page.goto(path)
      await pressToggle(page, 'ไทย')
      await checkPage(page, path, problems)
      const brand = await page.getByRole('link', { name: /Investhesis/ }).boundingBox()
      const toggle = await page.getByRole('radiogroup', { name: 'ภาษา' }).boundingBox()
      if (!brand || !toggle || Math.abs(brand.y + brand.height / 2 - (toggle.y + toggle.height / 2)) > 8 || toggle.x + toggle.width > PHONE.width) problems.push(`${path}: brand and toggle are not on one line`)
      await page.evaluate(() => localStorage.setItem('investhesis.language', 'en'))
    }
    expect(problems).toEqual([])
  })

  test('TC-E-1011: the Filters sheet, the account menu and the sidebar sheet fit the phone in Thai, and badges and the menu summary keep their tone marks', async ({ page }) => {
    const { user, api } = await userWithLanguage('th')
    await api.stock(us('AAPL', { name: 'Apple Inc', gicsSector: 'Information Technology', style: 'Growth', themes: ['AI', 'Cloud'] }))
    await api.stock(us('NVDA', { name: 'NVIDIA Corporation', gicsSector: 'Information Technology', holding: { shares: '5', averageCost: '100' } }))
    await api.stock(us('MSFT', { name: 'Microsoft', gicsSector: 'Information Technology' }))
    const problems: string[] = []
    await openSignedIn(page, user, '/stocks')
    await settled(page)

    await page.getByRole('button', { name: /^ตัวกรอง/ }).click()
    await expect(page.getByRole('dialog', { name: 'ตัวกรอง' })).toBeVisible()
    await checkPage(page, 'filters sheet', problems)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'สลับแถบด้านข้าง' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await checkPage(page, 'sidebar sheet', problems)
    await page.getByRole('dialog').getByRole('button', { name: 'เมนูบัญชี' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    await checkPage(page, 'account menu', problems)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')

    await page.goto('/concentration?lens=gicsSector')
    await settled(page)
    const badges = page.locator('[data-slot="badge"]')
    await expect(badges.first()).toBeVisible()
    for (const el of await badges.all()) {
      const info = await el.evaluate((node) => {
        const style = getComputedStyle(node)
        const box = node.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(node)
        const r = range.getBoundingClientRect()
        return { text: node.textContent ?? '', lineHeight: style.lineHeight, height: box.height, clip: node.scrollHeight - node.clientHeight, top: r.top - box.top, bottom: box.bottom - r.bottom }
      })
      if (info.clip > 1 || info.top < -0.5 || info.bottom < -0.5) problems.push(`badge "${info.text}": clip ${info.clip}, top ${info.top}, bottom ${info.bottom}`)
      // The shared Badge is h-5 for Latin text; in Thai it grows with its text (lang th).
      if (/[฀-๿]/.test(info.text) && info.lineHeight === '12px') problems.push(`badge "${info.text}" keeps the Latin 12px line height in Thai`)
    }
    expect(problems).toEqual([])
  })
})

test.describe('Thai at desktop width', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('TC-E-1012: nav labels fit the sidebar, table headers wrap, sheet headings wrap, nothing overlaps', async ({ page }) => {
    // Deviation: the app's sidebar is off-canvas (no icon-only mode), so there are no collapsed-sidebar tooltips to show;
    // the labels are checked in the expanded sidebar instead.
    const { user, api } = await userWithLanguage('th')
    for (const t of ['AAA', 'BBB']) await api.stock(us(t, { gicsSector: 'Energy', size: 'Mega', style: 'Dividend' }))
    await openSignedIn(page, user, '/stocks')
    await settled(page)

    const labels = await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link').evaluateAll((els) =>
      els.map((el) => ({ text: (el.textContent ?? '').trim(), clipped: [el, ...el.querySelectorAll('*')].some((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflow !== 'visible') })),
    )
    expect(labels.map((l) => l.text)).toEqual(['หุ้น', 'รายการโปรด', 'พอร์ต', 'การกระจุกตัว', 'ห่วงโซ่คุณค่า', 'รายการ', 'บันทึก', 'นำเข้า/ส่งออก'])
    expect(labels.filter((l) => l.clipped)).toEqual([])
    const headers = await page.getByRole('columnheader').evaluateAll((els) => els.map((el) => ({ text: el.textContent, overflow: getComputedStyle(el).textOverflow, clipped: el.scrollWidth > el.clientWidth + 1 })))
    expect(headers.length).toBeGreaterThan(5)
    for (const h of headers) {
      expect(h.overflow, `${h.text}`).not.toBe('ellipsis')
      expect(h.clipped, `${h.text}`).toBe(false)
    }
    await page.getByRole('button', { name: /^ตัวกรอง/ }).click()
    const sheet = page.getByRole('dialog', { name: 'ตัวกรอง' })
    await expect(sheet).toBeVisible()
    const sections = await sheet.getByRole('button', { expanded: false }).evaluateAll((els) =>
      els.map((el) => ({ text: (el.textContent ?? '').trim().slice(0, 30), clipped: el.scrollWidth > el.clientWidth + 1 || getComputedStyle(el).textOverflow === 'ellipsis' })),
    )
    expect(sections.length).toBeGreaterThan(10)
    expect(sections.filter((s) => s.clipped)).toEqual([])
    const overlaps = await sheet.getByRole('button', { expanded: false }).evaluateAll((els) => {
      const boxes = els.map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0)
      let n = 0
      for (let i = 1; i < boxes.length; i++) if (boxes[i]!.top < boxes[i - 1]!.bottom - 1) n++
      return n
    })
    expect(overlaps).toBe(0)
  })
})
