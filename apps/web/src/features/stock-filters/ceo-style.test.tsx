import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { csvOfRows } from '@/features/exports/export-rows'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { filterSearch, readFilters } from './filter-address'

const sample = () => [
  makeStock({ ticker: 'AAA', ceoStyle: 'turnaround' }),
  makeStock({ ticker: 'BBB', ceoStyle: 'turnaround' }),
  makeStock({ ticker: 'CCC', ceoStyle: 'founder_led' }),
  makeStock({ ticker: 'DDD', ceoStyle: null }),
]
const apiFor = (items = sample()) =>
  new StubApi({
    'GET /stocks': { items },
    'GET /lists': { items: [makeList('core', 'Core', 0)] },
    'GET /settings': DEFAULT_SETTINGS,
  })

describe('CEO style filter, Group by and export', () => {
  it('TC-U-2430: the filter section lists each style with a count and Not set last', async () => {
    renderApp('/stocks', apiFor())
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /CEO style/ }))
    const group = within(dialog).getByRole('group', { name: 'CEO style' })
    const labels = within(group).getAllByRole('checkbox').map((c) => c.getAttribute('aria-label'))
    expect(labels).toHaveLength(8)
    expect(labels).toContain('Founder-led, 1 stock')
    expect(labels).toContain('Turnaround, 2 stocks')
    expect(labels.at(-1)).toBe('Not set, 1 stock')
  })

  it('TC-U-2431: the address round-trips and a bad value is dropped with a note', () => {
    const view = readFilters(new URLSearchParams('?ceoStyle=turnaround&ceoStyle='))
    expect(view.notes).toEqual([])
    expect(filterSearch(view.state, view.sort)).toBe('?ceoStyle=turnaround&ceoStyle=')
    expect(readFilters(new URLSearchParams('?ceoStyle=boss')).notes).toHaveLength(1)
  })

  it('TC-U-2432: Group by CEO style names groups by label, Not set included, in English and Thai', async () => {
    renderApp('/concentration?lens=ceoStyle', apiFor())
    await screen.findByRole('heading', { level: 1, name: 'Concentration' }, { timeout: 8000 })
    expect(screen.getByRole('combobox', { name: 'Group by' })).toHaveTextContent('CEO style')
    for (const label of ['Turnaround', 'Founder-led', 'Not set']) {
      expect(screen.getByRole('button', { name: `Show stocks in ${label}` })).toBeInTheDocument()
    }
    await withLanguage('th', async () => {
      renderApp('/concentration?lens=ceoStyle', apiFor())
      expect(await screen.findByRole('button', { name: /พลิกฟื้นกิจการ/ }, { timeout: 8000 })).toBeInTheDocument()
    })
  })

  it('TC-U-2433: the CSV carries ceo_style with the canonical key', () => {
    const [head, row] = csvOfRows([makeStock({ ticker: 'AAA', ceoStyle: 'turnaround' })], new Map()).replace('﻿', '').split('\r\n')
    const column = (head ?? '').split(',').indexOf('ceo_style')
    expect(column).toBeGreaterThan(-1)
    expect((row ?? '').split(',')[column]).toBe('turnaround')
  })
})
