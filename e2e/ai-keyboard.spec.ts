import { expect, test } from '@playwright/test'
import { AI_KEYS, btn, cardOf, dialogOf, keyInput, openAi, seedAiNone } from './lib/ai.ts'
import { pointerUsed, trackPointer } from './lib/hc.ts'
import { openSignedIn } from './lib/kit.ts'

test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } })

const notBody = async (page: import('@playwright/test').Page) => expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true)

test.describe('AI providers by keyboard only', () => {
  test('TC-E-2933: menu, Settings, Connect, Show key, model by arrows, Save, Test, Use, Change, Esc and Remove without a pointer', async ({ page }) => {
    test.setTimeout(180_000)
    const { user, api } = await seedAiNone()
    await trackPointer(page)
    await openSignedIn(page, user, '/stocks')
    await page.getByRole('button', { name: 'Account menu' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeVisible()
    await page.getByRole('menuitem', { name: 'Settings' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: 'Preferences' })).toBeVisible()
    // The menu gives focus back to its trigger once it has left the page; wait for that, or Enter reopens it.
    await expect(page.getByRole('menu')).toHaveCount(0)
    // The account menu's Settings item opens Preferences; the Settings menu's AI providers link opens the page.
    await page.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name: 'AI providers' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: 'AI providers' })).toBeVisible()

    // Claude: Connect with Enter, key, Show with Space, model by arrows, Save with Enter.
    await btn(cardOf(page, 'anthropic'), 'Connect').focus()
    await page.keyboard.press('Enter')
    await expect(keyInput(dialogOf(page))).toBeFocused()
    await page.keyboard.type(AI_KEYS.claude)
    await page.keyboard.press('Tab')
    await expect(btn(dialogOf(page), 'Show key')).toBeFocused()
    await page.keyboard.press('Space')
    await expect(btn(dialogOf(page), 'Show key')).toHaveAttribute('aria-pressed', 'true')
    await expect(keyInput(dialogOf(page))).toHaveAttribute('type', 'text')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(dialogOf(page).getByRole('combobox')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('option', { name: 'Claude Sonnet 5.5' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('option', { name: 'Claude Opus 5.5' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialogOf(page).getByRole('combobox')).toHaveText('Claude Opus 5.5')
    // The list gives focus back to the combobox once it has left the page; wait for that, or Enter reopens it.
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(dialogOf(page).getByRole('combobox')).toBeFocused()
    await keyInput(dialogOf(page)).focus()
    await page.keyboard.press('Enter')
    await expect(dialogOf(page)).toBeHidden()
    await expect(btn(cardOf(page, 'anthropic'), 'Test connection')).toBeFocused()
    expect((await api.aiConnections()).body.connections[0]?.model).toBe('claude-opus-5-5')

    // OpenAI, the same way, so Use this provider exists.
    await btn(cardOf(page, 'openai'), 'Connect').focus()
    await page.keyboard.press('Enter')
    await expect(keyInput(dialogOf(page))).toBeFocused()
    await page.keyboard.type(AI_KEYS.ok)
    await page.keyboard.press('Enter')
    await expect(dialogOf(page)).toBeHidden()
    await expect(cardOf(page, 'openai').getByText('Connected')).toBeVisible()
    await notBody(page)

    await btn(cardOf(page, 'anthropic'), 'Test connection').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('[role=status][aria-live=polite]')).toContainText('Claude · Anthropic: Connected')
    await expect(btn(cardOf(page, 'anthropic'), 'Test connection')).toBeFocused()

    await btn(cardOf(page, 'openai'), 'Use this provider').focus()
    await page.keyboard.press('Enter')
    await expect(cardOf(page, 'openai').getByText('Active')).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'OpenAI' })).toBeFocused()

    await btn(cardOf(page, 'anthropic'), 'Change').focus()
    await page.keyboard.press('Enter')
    await expect(keyInput(dialogOf(page))).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialogOf(page)).toBeHidden()
    await expect(btn(cardOf(page, 'anthropic'), 'Change')).toBeFocused()

    await btn(cardOf(page, 'anthropic'), 'Remove').focus()
    await page.keyboard.press('Enter')
    const alert = page.getByRole('alertdialog')
    await expect(alert.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(alert.getByRole('button', { name: 'Remove' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(btn(cardOf(page, 'anthropic'), 'Connect')).toBeFocused()
    await notBody(page)
    expect(await pointerUsed(page)).toBe(false)
  })

  test('TC-E-2933: no keyboard trap: Tab cycles inside the open dialog and Shift+Tab goes back', async ({ page }) => {
    const { user } = await seedAiNone()
    await trackPointer(page)
    await openAi(page, user)
    await btn(cardOf(page, 'gemini'), 'Connect').focus()
    await page.keyboard.press('Enter')
    await expect(keyInput(dialogOf(page))).toBeFocused()
    const seen = new Set<string>()
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab')
      seen.add(await page.evaluate(() => `${document.activeElement?.tagName}:${(document.activeElement as HTMLElement | null)?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim().slice(0, 20)}`))
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
    }
    expect(seen.size).toBeGreaterThanOrEqual(4)
    await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(btn(cardOf(page, 'gemini'), 'Connect')).toBeFocused()
    expect(await pointerUsed(page)).toBe(false)
  })
})
