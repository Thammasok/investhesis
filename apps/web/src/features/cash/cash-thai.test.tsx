import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { expectNoEnglish } from '@/i18n/cases-helpers'
import { i18n } from '@/i18n/i18n'
import { ADBE, balancesOf, cashApi, cashRow, openCash, threeRows, tradeRow } from './cash-test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// Names that are data (the portfolio, the stock) stay as they are; USD, THB and tickers are allowlisted.
const DATA = ['Dime', 'Adobe', 'Inc', 'ADBE', 'Salary']

describe('cash in Thai', () => {
  it('TC-U-3247 the Cash tab, its row menu and every dialog kind have no English, and dates use the Thai month table', async () => {
    await i18n.changeLanguage('th')
    const log = threeRows()
    log.entries.push(cashRow({ kind: 'opening', date: '2026-01-02', currency: 'USD', amount: '2000.0000', usd: '2000.0000', balanceUsd: '2000.0000' }))
    openCash(cashApi(balancesOf([...log.entries, tradeRow({ kind: 'sell', stock: ADBE })])))
    await screen.findByRole('table', { name: 'รายการเงินสดของ Dime' })
    expect(screen.getByRole('tab', { name: 'เงินสด' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByText('28 พ.ย. 2026').length).toBeGreaterThan(0)
    await expectNoEnglish('cash tab', DATA)

    for (const name of ['ฝากเงิน', 'ถอนเงิน', 'แลกเงิน', 'เงินปันผล']) {
      await userEvent.click(screen.getByRole('button', { name }))
      const dialog = await screen.findByRole('dialog')
      await expectNoEnglish(`dialog ${name}`, DATA)
      expect(within(dialog).getAllByRole('radio').length).toBeGreaterThan(0)
      await userEvent.click(within(dialog).getByRole('button', { name: 'ยกเลิก' }))
      await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    }

    await userEvent.click(screen.getByRole('button', { name: /^การดำเนินการของฝากเงิน/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'ลบ…' }))
    await screen.findByRole('alertdialog')
    await expectNoEnglish('delete', DATA)
  })

  it('TC-U-3247 every cash key has a Thai text', async () => {
    const en = (await import('@/i18n/locales/en/cash')).default
    const th = (await import('@/i18n/locales/th/cash')).default
    const keys = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v !== null ? keys(v, `${p}${k}.`) : [`${p}${k.replace(/_(one|other)$/, '')}`]))
    expect([...new Set(keys(th))].sort()).toEqual([...new Set(keys(en))].sort())
  })
})
