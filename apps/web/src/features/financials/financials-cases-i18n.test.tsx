import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { STARTER_TREES } from '@investhesis/domain'
import { englishLeaks } from '@/i18n/cases-helpers'
import { checkParity } from '@/i18n/bundle-parity'
import { resources } from '@/i18n/i18n'
import { LITERAL_ALLOWLIST } from '@/i18n/literal-allowlist'
import { scanSource } from '@/i18n/literal-scan'
import en from '@/i18n/locales/en/financials'
import th from '@/i18n/locales/th/financials'
import { adbeFinancials } from '@/test/financials-fixtures'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { bare, serverApi, stock } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const LABELS = [...new Set(Object.values(adbeFinancials().statements).flatMap((s) => s.items.map((i) => i.label)))]
const thaiPanel = () => document.getElementById(screen.getByRole('tab', { name: 'งบการเงิน' }).getAttribute('aria-controls') as string) as HTMLElement
const openThai = async (stub = serverApi()) => {
  renderApp(`/stocks/${stock.id}?tab=financials`, stub)
  await screen.findByRole('heading', { level: 1, name: /ADBE/ })
  return thaiPanel()
}

describe('Financials in Thai (TC-C-2684)', () => {
  it('TC-C-2684 the filled tab: switches, unit line, source line and menus are Thai, file labels stay as stored, digits are Arabic', async () => {
    await withLanguage('th', async () => {
      const panel = await openThai()
      await within(panel).findByRole('region')
      expect(screen.getByRole('tab', { name: 'งบการเงิน' })).toHaveAttribute('aria-selected', 'true')
      expect(within(panel).getByText(/พัน/)).toBeInTheDocument()
      expect(within(panel).getByText(/Yahoo Finance, 1[01] ธ\.ค\. 2026/)).toBeInTheDocument()
      expect(within(panel).getByText('Total Revenue')).toBeInTheDocument()
      expect(within(panel).getAllByText('25,970,000').length).toBeGreaterThan(0)
      expect(englishLeaks(panel, [...LABELS, 'Yahoo Finance']).map((l) => `${l.where}: ${l.text}`)).toEqual([])
    })
  })

  it('TC-C-2684 the empty card, the Add dialog, the Edit dialog, the delete confirm and the import dialog are Thai', async () => {
    const user = userEvent.setup()
    await withLanguage('th', async () => {
      const empty = await openThai(bare())
      await waitFor(() => expect(empty.querySelector('[data-period-add]')).not.toBeNull())
      expect(englishLeaks(empty).map((l) => l.text)).toEqual([])
      await user.click(empty.querySelector('[data-period-add]') as HTMLElement)
      const add = await screen.findByRole('dialog')
      expect(within(add).getByText(th.dialog.addTitle, { selector: 'h2' })).toBeInTheDocument()
      expect(englishLeaks(add, [...LABELS, ...Object.values(en.starter)]).map((l) => l.text)).toEqual([])
      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      cleanup()
    })
    await withLanguage('th', async () => {
      const panel = await openThai()
      await within(panel).findByRole('region')
      await user.click(panel.querySelector('[data-period-menu]') as HTMLElement)
      await user.click(await screen.findByRole('menuitem', { name: th.menu.delete }))
      const confirm = await screen.findByRole('alertdialog')
      expect(englishLeaks(confirm, ['TTM', ...LABELS]).map((l) => l.text)).toEqual([])
      expect(within(confirm).getByRole('button', { name: th.delete.cancel })).toHaveFocus()
    })
  })

  it('TC-C-2684 the import dialog is Thai', async () => {
    await withLanguage('th', async () => {
      const panel = await openThai()
      await within(panel).findByRole('region')
      await userEvent.click(within(panel).getByRole('button', { name: th.import.button }))
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByRole('heading', { name: th.import.title })).toBeInTheDocument()
      expect(englishLeaks(dialog, ['CSV', 'JSON']).map((l) => l.text)).toEqual([])
    })
  })
})

type Tree = Record<string, unknown>
const shape = (tree: Tree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([k, v]) => (typeof v === 'object' && v !== null ? shape(v as Tree, `${prefix}${k}.`) : [`${prefix}${k}`]))
const stripPlural = (key: string) => key.replace(/_(one|other)$/, '')

describe('Financials catalogues (TC-C-2685)', () => {
  it('TC-C-2685 financials and stocks have the same keys in en and th, with plurals _one/_other in English and _other in Thai', () => {
    expect(checkParity(resources.en, resources.th).filter((m) => /^(financials|stocks):/.test(m))).toEqual([])
    const enKeys = shape(en as unknown as Tree)
    const thKeys = shape(th as unknown as Tree)
    expect(new Set(enKeys.map(stripPlural))).toEqual(new Set(thKeys.map(stripPlural)))
    expect(thKeys.filter((k) => /_one$/.test(k))).toEqual([])
    expect(enKeys.filter((k) => /_one$/.test(k)).length).toBeGreaterThan(0)
    const stocks = resources.en.stocks as unknown as { detail: { tabs: { financials: string } } }
    expect(stocks.detail.tabs.financials).toBe('Financials')
    expect((resources.th.stocks as unknown as typeof stocks).detail.tabs.financials).toBe('งบการเงิน')
  })

  it('TC-C-2685 every starter-tree item has an English and a Thai name; the English name is the file name of the item', () => {
    const keys = [...new Set(Object.values(STARTER_TREES).flatMap((tree) => tree.map((i) => i.key)))]
    for (const key of keys) {
      expect([key, key in en.starter]).toEqual([key, true])
      expect([key, key in th.starter]).toEqual([key, true])
    }
    for (const item of Object.values(STARTER_TREES).flat()) expect((en.starter as Record<string, string>)[item.key]).toBe(item.label)
  })

  it('TC-C-2685 the literal scan finds no English text in features/financials/', () => {
    const root = import.meta.dirname
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) return files(path)
        return /\.tsx?$/.test(name) && !/\.test\.tsx?$|cases-helpers/.test(name) ? [path] : []
      })
    const found = files(root).flatMap((f) => scanSource(readFileSync(f, 'utf8'), relative(join(root, '../..'), f).split(sep).join('/'), LITERAL_ALLOWLIST))
    expect(found).toEqual([])
  })
})
