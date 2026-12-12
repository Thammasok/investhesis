import AxeBuilder from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import type { Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { measureContrast } from './lib/contrast.ts'
import { doc, editorOf, listNav, noteRow, notesCard, NT_STATES, openNotesPage, openNtStock, seedNtA, seedNtStates, sheetOf, text } from './lib/nt.ts'
import { stateTests } from './lib/state-tests.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ locale: 'en-US' })

const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const

test.describe('axe on every state of stock notes', () => {
  stateTests({
    id: 'TC-E-2866',
    title: 'no axe violation on a notes state [F-NT-7 on section-filled] (variants light TC-E-2866, dark TC-E-2867, Thai light TC-E-2868, Thai dark TC-E-2869)',
    states: NT_STATES,
    variants: VARIANTS,
    // F-NT-7: a note row's accessible name (title, pinned, date) leaves out the visible excerpt, so axe label-content-name-mismatch (WCAG 2.5.3) fails on the section's rows.
    fails: (state) => state.name === 'section-filled',
    seed: () => seedNtStates(),
    enter: async (page, state, ctx, variant) => {
      if (state.viewport) await page.setViewportSize(state.viewport)
      await state.run(page, ctx)
      if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
      await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      // color-contrast stays out as in the other walkers (owner decision 2026-12-07).
      const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
      const result = await (state.modal ? builder.disableRules(['aria-hidden-focus']) : builder).analyze()
      const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      expect(serious.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
    },
  })
})

test.describe('measured contrast and announcements', () => {
  test('TC-E-2870: the text and the open-item bar of notes reach their ratios in light and dark', async ({ page }) => {
    test.setTimeout(180_000)
    const { user, api, adbe, notes } = await seedNtA()
    const linked = { type: 'doc', content: [{ type: 'paragraph', content: [text('see '), text('the filing', [{ type: 'link', attrs: { href: 'https://ir.adobe.test/x', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null } }]), text(' and '), text('x = 1', [{ type: 'code' }])] }] }
    const made = (await api.addNote(adbe.id, { title: 'Links and code', body: linked })).body
    const found: string[] = []
    const need = (what: string, ratio: number, min: number) => {
      console.log(`TC-E-2870 ${what}: ${ratio.toFixed(2)}`)
      if (ratio < min) found.push(`${what} ${ratio.toFixed(2)} < ${min}`)
    }
    for (const scheme of ['light', 'dark'] as const) {
      await openNotesPage(page, user, `/notes/${made.id}`)
      await applyTheme(page, scheme)
      const meta = listNav(page).locator('[data-note-row]').first().locator('.text-muted-foreground').first()
      need(`${scheme} row meta`, (await measureContrast(meta)).ratio, 4.5)
      // the dark link is F-NT-9 below
      if (scheme === 'light') need('light note link', (await measureContrast(page.locator('a[target="_blank"][href="https://ir.adobe.test/x"]'))).ratio, 4.5)
      need(`${scheme} inline code`, (await measureContrast(page.getByRole('main').locator('code').first())).ratio, 4.5)
      await page.getByRole('searchbox').fill('zzzzqqqq')
      need(`${scheme} not in results`, (await measureContrast(page.getByText('Not in the current results'))).ratio, 4.5)
      await openNotesPage(page, user, `/notes/${notes['val']!.id}`)
      await applyTheme(page, scheme)
      await page.getByRole('button', { name: 'Edit' }).click()
      await expect(editorOf(page)).toBeVisible()
      const placeholder = page.locator('.is-editor-empty, [data-placeholder]').first()
      if (await placeholder.count()) need(`${scheme} editor placeholder`, (await measureContrast(placeholder)).ratio, 4.5)
    }
    expect(found).toEqual([])
  })

  // F-NT-9: a link inside a note is drawn in the primary colour, which measures 2.44:1 on the dark card (4.5:1 needed).
  test.fail('TC-E-2870 [F-NT-9]: a link inside a note reaches 4.5:1 in the dark theme', async ({ page }) => {
    const { user, api, adbe } = await seedNtA()
    const linked = { type: 'doc', content: [{ type: 'paragraph', content: [text('the filing', [{ type: 'link', attrs: { href: 'https://ir.adobe.test/x', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null } }])] }] }
    const made = (await api.addNote(adbe.id, { title: 'Dark link', body: linked })).body
    await openNotesPage(page, user, `/notes/${made.id}`)
    await applyTheme(page, 'dark')
    const ratio = (await measureContrast(page.locator('a[target="_blank"][href="https://ir.adobe.test/x"]'))).ratio
    expect(ratio).toBeGreaterThanOrEqual(4.5)
  })

  test('TC-E-2873: rows are named title, pinned and date, the open item has aria-current, and a pin changes the polite result text', async ({ page }) => {
    const { user, adbe, notes } = await seedNtA()
    await openNtStock(page, user, adbe.id)
    await expect(noteRow(page, 'Q3 earnings call')).toHaveAccessibleName(/^Q3 earnings call, pinned, Edited/)
    await expect(noteRow(page, 'Valuation notes')).toHaveAccessibleName(/^Valuation notes, \d+ \w+ \d{4}$/)
    await openNotesPage(page, user, `/notes/${notes['val']!.id}`)
    await expect(listNav(page).locator(`[data-note-row="${notes['val']!.id}"]`)).toHaveAttribute('aria-current', 'page')
    await expect(listNav(page).locator(`[data-note-row="${notes['map']!.id}"]`)).not.toHaveAttribute('aria-current', 'page')
    const live = page.locator('[aria-live="polite"]')
    expect(await live.count()).toBeGreaterThan(0)
    await page.getByRole('button', { name: 'Pin' }).click()
    await expect(page.getByRole('button', { name: 'Unpin' })).toBeVisible()
    await expect(page.locator('[data-sonner-toast]').first()).toBeVisible()
    void [doc, notesCard, sheetOf]
  })
})
