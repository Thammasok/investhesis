import { expect, type Locator, type Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, type Api, type TestUser } from './sl.ts'

/** Sentinel keys: the fake provider answers from the last word (`-ok`, `-nomodel`, `-fail`, `-limit`, `-down`). */
export const AI_KEYS = {
  sentinel: 'KEY-SENTINEL-e2e-0000000000-ok',
  claude: 'sk-ant-e2e-0000000000-ok',
  gemini: 'AIza-test-0000000000-ok',
  ok: 'sk-test-e2e-0000000000-ok',
  nomodel: 'sk-test-e2e-0000000000-nomodel',
  fail: 'sk-test-e2e-0000000000-fail',
  limit: 'sk-test-e2e-0000000000-limit',
  down: 'sk-test-e2e-0000000000-down',
} as const

/** What the page names each provider (data, not catalogue text). */
export const PROVIDER_NAMES = { anthropic: 'Claude · Anthropic', openai: 'OpenAI', gemini: 'Gemini · Google' } as const
export type ProviderId = keyof typeof PROVIDER_NAMES
export const PROVIDER_HOSTS = ['api.anthropic.com', 'api.openai.com', 'generativelanguage.googleapis.com']

export type AiSeed = { user: TestUser; api: Api }

/** Dataset AI-A: Claude active and connected, OpenAI refused with the custom id `my-gpt:v1`, Gemini not saved. A new investor each call. */
export async function seedAiA(user?: TestUser): Promise<AiSeed> {
  const owner = user ?? (await newUser('e2e-ai'))
  const api = await apiAs(owner)
  await must(api.saveAiConnection('anthropic', { apiKey: AI_KEYS.claude, model: 'claude-sonnet-5-5' }))
  await must(api.saveAiConnection('openai', { apiKey: AI_KEYS.fail, model: 'my-gpt:v1' }))
  return { user: owner, api }
}

/** A new investor with nothing saved. */
export async function seedAiNone(): Promise<AiSeed> {
  const user = await newUser('e2e-ai')
  return { user, api: await apiAs(user) }
}

/** Three providers saved: Claude active, OpenAI and Gemini connected and inactive. */
export async function seedAiThree(): Promise<AiSeed> {
  const seed = await seedAiNone()
  await must(seed.api.saveAiConnection('anthropic', { apiKey: AI_KEYS.claude, model: 'claude-sonnet-5-5' }))
  await must(seed.api.saveAiConnection('openai', { apiKey: AI_KEYS.ok, model: 'gpt-6.2-astra' }))
  await must(seed.api.saveAiConnection('gemini', { apiKey: AI_KEYS.gemini, model: 'gemini-3.8-flash' }))
  return seed
}

async function must<T extends { status: number; body: unknown }>(res: Promise<T>): Promise<T> {
  const r = await res
  if (r.status >= 300) throw new Error(`ai seed call -> ${r.status} ${JSON.stringify(r.body)}`)
  return r
}

// ---- locators ----------------------------------------------------------------------------

export const AI_H1 = /^(AI providers|ผู้ให้บริการ AI)$/
export const cardOf = (page: Page, provider: ProviderId): Locator => page.getByRole('region', { name: PROVIDER_NAMES[provider] })
export const dialogOf = (page: Page): Locator => page.getByRole('dialog')
export const keyInput = (scope: Page | Locator): Locator => scope.getByLabel(/^(API key|คีย์ API)/, { exact: false }).and(scope.locator('input'))
export const polite = (page: Page): Locator => page.locator('[role=status][aria-live=polite]')
export const toastOf = (page: Page, text: string | RegExp): Locator => page.locator('[data-sonner-toast]').filter({ hasText: text })
export const btn = (scope: Page | Locator, name: string | RegExp): Locator => scope.getByRole('button', { name })

/** Opens the account menu; below 768 px the sidebar is a sheet, so it is opened first. */
export async function openAccountMenu(page: Page) {
  const menu = page.getByRole('button', { name: /^(Account menu|เมนูบัญชี)$/ })
  if (!(await menu.isVisible())) await page.getByRole('button', { name: /^(Toggle Sidebar|สลับแถบด้านข้าง)/ }).first().click()
  await menu.click()
}

export async function openAi(page: Page, user: TestUser, path = '/settings/ai') {
  await openSignedIn(page, user, path)
  await expect(page.getByRole('heading', { level: 1, name: AI_H1 })).toBeVisible()
  await settled(page)
}

/** Connects a provider through the dialog: key, optional model by display name, Save and check. */
export async function connectViaUi(page: Page, provider: ProviderId, key: string, model?: string) {
  await btn(cardOf(page, provider), /^(Connect|เชื่อมต่อ)$/).click()
  const dialog = dialogOf(page)
  await keyInput(dialog).fill(key)
  if (model) {
    await dialog.getByRole('combobox').click()
    await page.getByRole('option', { name: model }).click()
  }
  await dialog.getByRole('button', { name: /^(Save and check|บันทึกและตรวจสอบ)$/ }).click()
  await expect(dialog).toBeHidden()
}

/** Every request of the page to `/api/ai/*` with its body and its response (status, headers, body text). */
export type AiTraffic = { method: string; url: string; postData: string | null; requestHeaders: Record<string, string>; status: number; responseHeaders: Record<string, string>; responseText: string }
export function recordAiTraffic(page: Page): AiTraffic[] {
  const seen: AiTraffic[] = []
  page.on('response', async (res) => {
    const req = res.request()
    if (!new URL(res.url()).pathname.includes('/api/ai/')) return
    const responseText = await res.text().catch(() => '')
    seen.push({ method: req.method(), url: res.url(), postData: req.postData(), requestHeaders: await req.allHeaders(), status: res.status(), responseHeaders: await res.allHeaders(), responseText })
  })
  return seen
}

/** The whole visible and attribute text of the page plus every storage and the address, for "no key anywhere" checks. */
export async function everythingOnPage(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const dbs = (await indexedDB.databases?.()) ?? []
    return [document.documentElement.outerHTML, document.title, location.href, JSON.stringify(history.state ?? null), JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }), document.cookie, JSON.stringify(dbs)].join('\n')
  })
}

export const checkedAtOf = async (api: Api, provider: ProviderId) => (await api.aiConnections()).body.connections.find((c) => c.provider === provider)?.check?.checkedAt

// ---- screen states for axe, 360 px and Thai (TC-E-2934, TC-E-2936) --------------------------

export type AiState = { name: string; fresh?: boolean; modal?: boolean; run: (page: Page, c: AiSeed) => Promise<void> }
const page_ = (path = '/settings/ai') => (p: Page, c: AiSeed) => openAi(p, c.user, path)
const connectOn = (provider: ProviderId) => async (p: Page, c: AiSeed) => {
  await openAi(p, c.user)
  await btn(cardOf(p, provider), /^(Connect|เชื่อมต่อ)$/).click()
  await expect(dialogOf(p)).toBeVisible()
}

export const AI_STATES: AiState[] = [
  { name: 'none', run: async (p) => openAi(p, (await seedAiNone()).user) },
  { name: 'mixed', run: page_() },
  {
    name: 'no-active',
    run: async (p) => {
      const s = await seedAiThree()
      await s.api.removeAi('anthropic')
      await openAi(p, s.user)
    },
  },
  {
    name: 'unavailable',
    run: async (p, c) => {
      await p.route(/\/api\/ai\/connections$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ available: false, connections: [] }) }))
      await openSignedIn(p, c.user, '/settings/ai')
      await expect(p.getByText(/AI setup is not available|ไม่พร้อมใช้งาน/)).toBeVisible()
    },
  },
  {
    name: 'load-error',
    run: async (p, c) => {
      await p.route(/\/api\/ai\/connections$/, (r) => r.abort('failed'))
      await openSignedIn(p, c.user, '/settings/ai')
      await expect(p.getByRole('button', { name: /^(Retry|ลองอีกครั้ง)$/ })).toBeVisible()
    },
  },
  { name: 'connect-empty', modal: true, run: connectOn('gemini') },
  {
    name: 'connect-errors',
    modal: true,
    run: async (p, c) => {
      await connectOn('gemini')(p, c)
      await dialogOf(p).getByRole('button', { name: /^(Save and check|บันทึกและตรวจสอบ)$/ }).click()
      await expect(dialogOf(p).locator('[data-invalid], [aria-invalid="true"]').first()).toBeVisible()
    },
  },
  {
    name: 'connect-saving',
    modal: true,
    fresh: true,
    run: async (p, c) => {
      await p.route(/\/api\/ai\/connections\/gemini$/, async (r) => {
        await new Promise((done) => setTimeout(done, 20_000))
        await r.continue().catch(() => undefined)
      })
      await connectOn('gemini')(p, c)
      await keyInput(dialogOf(p)).fill(AI_KEYS.gemini)
      await dialogOf(p).getByRole('button', { name: /^(Save and check|บันทึกและตรวจสอบ)$/ }).click()
      await expect(dialogOf(p).getByRole('button', { name: /^(Checking…|กำลังตรวจสอบ)/ })).toBeVisible()
    },
  },
  {
    name: 'connect-custom',
    modal: true,
    run: async (p, c) => {
      await connectOn('gemini')(p, c)
      await dialogOf(p).getByRole('combobox').click()
      await p.getByRole('option', { name: /^(Other model id…|รหัสโมเดลอื่น)/ }).click()
      await expect(dialogOf(p).getByRole('textbox', { name: /^(Model id|รหัสโมเดล)/ })).toBeVisible()
    },
  },
  {
    name: 'change',
    modal: true,
    run: async (p, c) => {
      await openAi(p, c.user)
      await btn(cardOf(p, 'anthropic'), /^(Change|เปลี่ยน)$/).click()
      await expect(dialogOf(p)).toBeVisible()
    },
  },
  {
    name: 'remove',
    modal: true,
    run: async (p, c) => {
      await openAi(p, c.user)
      await btn(cardOf(p, 'openai'), /^(Remove|ลบ)$/).click()
      await expect(p.getByRole('alertdialog')).toBeVisible()
    },
  },
  {
    name: 'account-menu',
    modal: true,
    run: async (p, c) => {
      await openAi(p, c.user)
      await openAccountMenu(p)
      await expect(p.getByRole('menuitem').first()).toBeVisible()
    },
  },
]
