import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page, type Request } from '@playwright/test'
import { pickLanguage, pressToggle, recordRequests, userWithLanguage } from './lib/i18n.ts'
import { openSignedIn, settled, signedIn, STORAGE_KEY, us, WEB_ORIGIN } from './lib/sl.ts'

// i18n v2.0 T-008 (TC-E-1015, 1019). Nothing leaves the machine, no catalogue or font host is called, the language is
// sent in one request only, and the Thai font follows the text on screen.
// A wrong locator should fail in seconds, not wait out the test timeout.
test.use({ locale: 'en-US', actionTimeout: 15_000 })

const SUPABASE = 'http://127.0.0.1:54321'
const SENTINEL = 'SENTINEL-i18n-4f2a9c'
const isFont = (r: Request) => /noto-sans-thai/.test(r.url())

async function walk(page: Page, user: { email: string; password: string }, opts: { authPages: boolean; thai: boolean }) {
  if (opts.authPages) {
    for (const path of ['/auth/sign-in', '/auth/forgot-password', '/auth/link-expired']) await page.goto(path)
    await page.goto('/auth/sign-in')
    if (opts.thai) await pressToggle(page, 'ไทย')
    await page.getByLabel(opts.thai ? 'อีเมล' : 'Email').fill(user.email)
    await page.getByLabel(opts.thai ? 'รหัสผ่าน' : 'Password', { exact: true }).fill(user.password)
    await page.getByRole('button', { name: opts.thai ? 'เข้าสู่ระบบ' : 'Sign in' }).click()
    await expect(page.getByRole('navigation', { name: /^(Main|เมนูหลัก)$/ })).toBeVisible()
  } else {
    // No visit to an auth page (openSignedIn passes through one, and the toggle there spells ไทย): the session is placed before any script runs.
    const { session } = await signedIn(user.email, user.password)
    await page.context().addInitScript(([key, value]) => localStorage.setItem(key as string, value as string), [STORAGE_KEY, JSON.stringify(session)])
    await page.goto('/stocks')
  }
  await settled(page)
  for (const path of ['/stocks', '/lists', '/concentration', '/chains', '/import-export']) {
    await page.goto(path)
    await settled(page)
    const inRange = await page.evaluate(() => [...(document.body.innerText + [...document.querySelectorAll('[title],[aria-label],[placeholder]')].map((e) => e.getAttribute('title') ?? e.getAttribute('aria-label') ?? e.getAttribute('placeholder')).join(' '))].filter((c) => /[\u0E01-\u0E5B\u200C\u200D\u25CC\u02D7\u0303\u0331]/.test(c)).join(''))
    if (inRange) console.log(`FONTDEBUG ${path}: ${JSON.stringify(inRange)}`)
  }
  await page.goto('/stocks')
  await settled(page)
  await page.getByRole('searchbox').fill(SENTINEL)
  await settled(page)
  await page.getByRole('searchbox').fill('')
  const [download] = await Promise.all([page.waitForEvent('download'), (async () => {
    await page.getByRole('button', { name: /^(Export|ส่งออก)$/ }).click()
    await page.getByRole('menuitem', { name: /CSV/ }).click()
  })()])
  await download.path()
}

test.describe('what leaves the browser', () => {
  test('TC-E-1015: a Thai session talks to the web origin and local Supabase only, loads no catalogue, and sends the language once', async ({ page }) => {
    test.setTimeout(180_000)
    const { user, api } = await userWithLanguage(null)
    await api.stock(us('AAA', { name: 'Apple Inc', gicsSector: 'Energy' }))
    const requests = recordRequests(page)
    const modulesLoaded = { at: 0 }

    await walk(page, user, { authPages: true, thai: true })
    await page.goto('/stocks')
    await settled(page)
    // A full page load fetches the app's modules again (the dev server serves the catalogues as modules), so the
    // "no catalogue request" interval is measured on in-app navigation and switches only.
    modulesLoaded.at = requests.length
    await pickLanguage(page, 'English')
    for (const name of ['Concentration', 'Lists', 'Stocks']) await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click()
    await pickLanguage(page, 'ไทย')
    await settled(page)

    const origins = new Set(requests.map((r) => new URL(r.url()).origin).filter((o) => o !== 'null'))
    expect([...origins].filter((o) => o !== WEB_ORIGIN && o !== SUPABASE)).toEqual([])
    for (const r of requests) {
      expect(r.url(), 'font host').not.toMatch(/fonts\.(googleapis|gstatic)\.com/)
      expect(r.url(), 'catalogue json').not.toMatch(/locales\/.*\.json|\/i18n\/.*\.json/)
    }
    // After the first load, no catalogue module is requested again by a switch or an in-app navigation.
    expect(requests.slice(modulesLoaded.at).filter((r) => /\/i18n\/locales\//.test(r.url()))).toEqual([])
    const settingsWrites = requests.filter((r) => r.url().includes('/api/settings') && r.method() === 'PATCH')
    expect(settingsWrites.map((r) => r.postDataJSON())).toEqual([{ language: 'en' }, { language: 'th' }])
    for (const r of requests.filter((x) => !settingsWrites.includes(x))) {
      expect(r.url()).not.toMatch(/[?&](lng|lang|language|locale)=/)
      expect(r.postData() ?? '').not.toMatch(/"language"/)
      expect(Object.keys(r.headers()).filter((h) => /^x-.*lang|^x-locale/.test(h))).toEqual([])
    }
    const fonts = requests.filter(isFont)
    expect(fonts.length).toBeGreaterThanOrEqual(1)
    // One file; a full page load asks for it again and the browser cache decides, so only the URL is counted.
    expect(new Set(fonts.map((f) => f.url())).size).toBe(1)
    for (const f of fonts) expect(new URL(f.url()).origin).toBe(WEB_ORIGIN)
    const log = readFileSync(join(__dirname, '.output/dev-server.log'), 'utf8').split('\n').filter((l) => !l.includes('[vite]')).join('\n')
    expect(log).not.toContain(SENTINEL)
  })

  test('TC-E-1015: an English session that never shows Thai text does not request the Thai font file', async ({ page }) => {
    test.setTimeout(180_000)
    const { user, api } = await userWithLanguage(null)
    await api.stock(us('AAA', { name: 'Apple Inc' }))
    const requests = recordRequests(page)

    await walk(page, user, { authPages: false, thai: false })

    expect(requests.filter(isFont).map((r) => r.url())).toEqual([])
    for (const r of requests) expect(r.url()).not.toMatch(/fonts\.(googleapis|gstatic)\.com/)
    expect(requests.filter((r) => r.method() !== 'GET' && r.url().includes('/api/settings'))).toEqual([])
  })

  test.fail('TC-E-1015 [F-I18N-4]: an English session through the auth pages does not request the Thai font file', async ({ page }) => {
    // The language toggle always spells the Thai option in Thai (ไทย), so the Thai subset loads on every auth page.
    const { user } = await userWithLanguage(null)
    const requests = recordRequests(page)

    await walk(page, user, { authPages: true, thai: false })

    expect(requests.filter(isFont).map((r) => r.url())).toEqual([])
  })
})

test.describe('the Thai face', () => {
  test('TC-E-1019: the Thai subset is applied after the first family, loads once Thai text shows, and Thai glyphs use it', async ({ page }) => {
    const { user, api } = await userWithLanguage('th')
    await api.stock(us('AAPL', { name: 'บริษัท แอปเปิล จำกัด' }))
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    await expect(page.getByRole('heading', { level: 1, name: 'หุ้น' })).toBeVisible()

    const info = await page.evaluate(async () => {
      await document.fonts.ready
      const family = getComputedStyle(document.body).fontFamily.split(',').map((f) => f.trim().replace(/^["']|["']$/g, ''))
      const faces = [...document.fonts].map((f) => `${f.family.replace(/["']/g, '')}:${f.status}`)
      // The Thai heading and a Latin ticker are measured with the page's stack and with the Thai face alone.
      const probe = (text: string, font: string) => {
        const span = document.createElement('span')
        span.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:16px ${font}`
        span.textContent = text
        document.body.append(span)
        const w = span.getBoundingClientRect().width
        span.remove()
        return w
      }
      return { family, faces, thaiStack: probe('การกระจุกตัว', 'var(--font-sans)'), thaiOnly: probe('การกระจุกตัว', '"Noto Sans Thai Variable"'), thaiGeneric: probe('การกระจุกตัว', 'monospace') }
    })

    expect(info.family.indexOf('Noto Sans Thai Variable')).toBe(1)
    expect(['ui-sans-serif', 'sans-serif', 'system-ui']).toContain(info.family.at(-1))
    expect(info.faces.some((f) => /^Noto Sans Thai Variable:loaded$/.test(f))).toBe(true)
    expect(info.thaiStack).toBeCloseTo(info.thaiOnly, 0)
    expect(Math.abs(info.thaiStack - info.thaiGeneric)).toBeGreaterThan(1)
  })

  test.fail('TC-E-1019 [F-I18N-1]: Latin text is drawn in Geist (the stack names Geist Variable first and that face loads)', async ({ page }) => {
    const { user, api } = await userWithLanguage('th')
    await api.stock(us('AAPL', { name: 'Apple Inc' }))
    await openSignedIn(page, user, '/stocks')
    await settled(page)

    const info = await page.evaluate(async () => {
      await document.fonts.ready
      return { first: getComputedStyle(document.body).fontFamily.split(',')[0]?.trim().replace(/^["']|["']$/g, ''), faces: [...document.fonts].map((f) => `${f.family.replace(/["']/g, '')}:${f.status}`) }
    })

    expect(info.first).toBe('Geist Variable')
    expect(info.faces).toContain('Geist Variable:loaded')
  })
})
