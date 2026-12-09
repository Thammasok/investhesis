import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/render-app'
import { makeList } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'

describe('lists table on the data table (data-tables FR-019)', () => {
  it('TC-U-2180 pins Name and keeps its order, with no Columns menu and no pagination', async () => {
    renderApp('/lists', new StubApi({ 'GET /lists': { items: [makeList('b', 'beta', 1), makeList('a', 'Alpha', 2), makeList('g', 'gamma', 3)] }, 'GET /stocks': { items: [] } }))
    await screen.findByRole('heading', { level: 1, name: 'Lists' })
    const table = screen.getByRole('table')
    const body = within(table).getAllByRole('row').slice(1)
    expect(body.map((r) => within(r).getAllByRole('cell')[0]?.textContent)).toEqual(['Alpha', 'beta', 'gamma'])
    const name = within(table).getByRole('columnheader', { name: /Name/ })
    expect(name.style.position).toBe('sticky')
    expect(name.style.insetInlineStart).toBe('0px')
    expect(name).toHaveAttribute('aria-sort', 'ascending')
    expect(screen.queryByRole('button', { name: 'Columns' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: /^Pages of/ })).toBeNull()
    expect(table.closest('[data-slot="data-table"]')).not.toBeNull()
  })
})
