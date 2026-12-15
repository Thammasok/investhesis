import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { BackupV12 } from '../packages/domain/src/index.ts'
import { AI_KEYS, btn, cardOf, connectViaUi, dialogOf, everythingOnPage, keyInput, openAi, PROVIDER_HOSTS, recordAiTraffic, seedAiA, seedAiNone } from './lib/ai.ts'
import { switchInPlace } from './lib/i18n.ts'
import { openSignedIn } from './lib/kit.ts'
import { apiAs, newUser } from './lib/sl.ts'

test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } })

// zz-api-logs.spec.ts scans the whole server log for this once every spec has run (TC-E-2931).
export const AI_SENTINEL: string = AI_KEYS.sentinel

const slices = (s: string, n = 8) => Array.from({ length: s.length - n + 1 }, (_, i) => s.slice(i, i + n))

/** Connect, change, test, activate and remove with the sentinel key, as a user would. */
async function useEverything(page: import('@playwright/test').Page) {
  const { user, api } = await seedAiNone()
  await openAi(page, user)
  await connectViaUi(page, 'anthropic', AI_SENTINEL)
  await connectViaUi(page, 'openai', AI_SENTINEL)
  await btn(cardOf(page, 'anthropic'), 'Change').click()
  await keyInput(dialogOf(page)).fill(AI_SENTINEL)
  await dialogOf(page).getByRole('button', { name: 'Save and check' }).click()
  await expect(dialogOf(page)).toBeHidden()
  await btn(cardOf(page, 'openai'), 'Test connection').click()
  await expect(page.locator('[data-sonner-toast]').first()).toBeVisible()
  await btn(cardOf(page, 'openai'), 'Use this provider').click()
  await expect(cardOf(page, 'openai').getByText('Active')).toBeVisible()
  await btn(cardOf(page, 'anthropic'), 'Remove').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click()
  await expect(cardOf(page, 'anthropic').getByText('Not connected')).toBeVisible()
  return { user, api }
}

test.describe('ai providers: no key leaves the form', () => {
  test('TC-E-2928: the sentinel is only in the body of the save requests; no URL, header or response holds it or a slice', async ({ page }) => {
    test.setTimeout(120_000)
    const traffic = recordAiTraffic(page)
    await useEverything(page)
    await expect.poll(() => traffic.filter((t) => t.method === 'DELETE').length).toBe(1)
    expect(traffic.length).toBeGreaterThanOrEqual(8)
    const needles = [AI_SENTINEL, ...slices(AI_SENTINEL)]
    for (const t of traffic) {
      const where = `${t.method} ${new URL(t.url).pathname}`
      const saves = t.method === 'PUT' && /\/ai\/connections\/(anthropic|openai|gemini)$/.test(t.url)
      for (const n of needles) {
        expect(t.url, where).not.toContain(n)
        expect(t.responseText, where).not.toContain(n)
        expect(JSON.stringify(t.responseHeaders), where).not.toContain(n)
        expect(JSON.stringify({ ...t.requestHeaders, authorization: '' }), where).not.toContain(n)
        if (!saves) expect(t.postData ?? '', where).not.toContain(n)
      }
      expect(t.responseText, where).not.toMatch(/"(apiKey|key|ciphertext|nonce)"\s*:/)
    }
    const savesWithKey = traffic.filter((t) => t.method === 'PUT' && t.postData?.includes(AI_SENTINEL))
    expect(savesWithKey.length).toBe(3)
  })

  test('TC-E-2929: no key text in any storage, the address, the title or the DOM, before and after reopening Change', async ({ page }) => {
    test.setTimeout(120_000)
    const { user } = await seedAiNone()
    await openAi(page, user)
    await btn(cardOf(page, 'anthropic'), 'Connect').click()
    const input = keyInput(dialogOf(page))
    await input.fill(AI_SENTINEL)
    await expect(input).toHaveAttribute('type', 'password')
    await dialogOf(page).getByRole('button', { name: 'Save and check' }).click()
    await expect(dialogOf(page)).toBeHidden()
    const afterSave = await everythingOnPage(page)
    expect(afterSave).not.toContain(AI_SENTINEL)
    for (const s of slices(AI_SENTINEL, 10)) expect(afterSave).not.toContain(s)
    await btn(cardOf(page, 'anthropic'), 'Change').click()
    await expect(keyInput(dialogOf(page))).toHaveValue('')
    expect(await everythingOnPage(page)).not.toContain(AI_SENTINEL)
    await keyInput(dialogOf(page)).fill(AI_SENTINEL)
    await page.keyboard.press('Escape')
    await expect(dialogOf(page)).toBeHidden()
    expect(await everythingOnPage(page)).not.toContain(AI_SENTINEL)
    // A typed key shows as dots: a password input draws its characters as bullets.
    await btn(cardOf(page, 'anthropic'), 'Change').click()
    await keyInput(dialogOf(page)).fill(AI_SENTINEL)
    expect(await keyInput(dialogOf(page)).evaluate((el) => (el as HTMLInputElement).type)).toBe('password')
    const cookies = await page.context().cookies()
    expect(JSON.stringify(cookies)).not.toContain(AI_SENTINEL)
  })

  test('TC-E-2930: the browser calls no provider host and no host but the app and API origins, in English and in Thai', async ({ page }) => {
    test.setTimeout(120_000)
    const hosts = new Set<string>()
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) hosts.add(new URL(r.url()).host)
    })
    const { user } = await seedAiNone()
    await openAi(page, user)
    await connectViaUi(page, 'anthropic', AI_KEYS.claude)
    await btn(cardOf(page, 'anthropic'), 'Test connection').click()
    await switchInPlace(page, 'th')
    await btn(cardOf(page, 'anthropic'), 'ทดสอบการเชื่อมต่อ').click()
    await expect(page.locator('[data-sonner-toast]').first()).toBeVisible()
    for (const h of hosts) {
      expect(PROVIDER_HOSTS.some((p) => h.includes(p)), h).toBe(false)
      expect(h, h).toMatch(/^(localhost|127\.0\.0\.1)(:\d+)?$/)
    }
  })

  test('TC-E-2932: another investor sees none of my connections and cannot change them', async ({ page }) => {
    const a = await seedAiA()
    const b = await newUser('e2e-ai-b')
    const apiB = await apiAs(b)
    await openAi(page, b)
    for (const p of ['anthropic', 'openai', 'gemini'] as const) await expect(cardOf(page, p).getByText('Not connected')).toBeVisible()
    await expect(page.getByText('Active', { exact: true })).toHaveCount(0)
    expect((await apiB.aiConnections()).body.connections).toEqual([])
    expect((await apiB.checkAi('anthropic')).status).toBe(404)
    expect((await apiB.setActiveAi('anthropic')).status).toBe(404)
    await connectViaUi(page, 'anthropic', AI_KEYS.ok)
    const mine = (await a.api.aiConnections()).body.connections.find((c) => c.provider === 'anthropic')!
    expect([mine.keyHint, mine.model, mine.active]).toEqual(['0-ok', 'claude-sonnet-5-5', true])
    expect(mine.check?.status).toBe('connected')
    await openSignedIn(page, a.user, '/settings/ai')
    await expect(cardOf(page, 'anthropic').getByText('Active')).toBeVisible()
    await expect(cardOf(page, 'openai').getByText('Key refused')).toBeVisible()
  })

  test('TC-E-2945: the JSON and CSV backups carry nothing of the connections', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api } = await seedAiA()
    await api.stock({ ticker: 'ADBE', market: 'US', exchange: 'NASDAQ', name: 'Adobe Inc.' })
    await openSignedIn(page, user, '/import-export')
    const [json] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download JSON' }).click()])
    const text = readFileSync((await json.path()) as string, 'utf8')
    const backup = BackupV12.parse(JSON.parse(text))
    expect(backup.formatVersion).toBe(12)
    const csv = (await api.backup('csv')).text
    for (const body of [text, csv]) for (const word of ['apiKey', 'ciphertext', 'nonce', 'keyHint', 'sk-ant', 'sk-test', AI_KEYS.fail]) expect(body).not.toContain(word)
    expect(Object.keys(backup).some((k) => /^ai/i.test(k))).toBe(false)
  })
})
