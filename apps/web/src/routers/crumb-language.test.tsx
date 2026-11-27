import { act, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { i18n } from '@/i18n/i18n'
import { renderApp } from '@/test/render-app'
import { makeList } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'
import { crumbOf } from './route-handle'

describe('breadcrumb language', () => {
  it('TC-U-1038 crumbs follow the language and user text stays', async () => {
    const api = new StubApi({
      'GET /lists/d1': () => makeList('d1', 'Dividend', 0),
      'GET /lists': () => ({ items: [makeList('d1', 'Dividend', 0)] }),
      'GET /stocks': () => ({ items: [] }),
    })
    renderApp('/lists/d1', api)
    const nav = await screen.findByRole('navigation', { name: 'breadcrumb' })
    expect(nav).toHaveTextContent('ListsDividend')
    await act(async () => {
      await i18n.changeLanguage('th')
    })
    expect(screen.getByRole('navigation', { name: 'breadcrumb' })).toHaveTextContent('รายการDividend')
    expect(screen.getByRole('link', { name: 'รายการ' })).toHaveAttribute('href', '/lists')
    expect(screen.getByText('Dividend', { selector: '[aria-current="page"]' })).toBeInTheDocument()
  })

  it('TC-U-1038 crumbOf takes a key, a literal or a function of (params, data, t)', async () => {
    const t = i18n.t
    expect(crumbOf({ crumb: 'common:crumbs.stocks' }, {}, undefined, t)).toBe('Stocks')
    expect(crumbOf({ crumb: 'Plain literal' }, {}, undefined, t)).toBe('Plain literal')
    expect(crumbOf({ crumb: (_p: unknown, _d: unknown, tt: typeof t) => tt('common:crumbs.lists') }, {}, undefined, t)).toBe('Lists')
    expect(crumbOf({}, {}, undefined, t)).toBeUndefined()
    await i18n.changeLanguage('th')
    expect(crumbOf({ crumb: 'common:crumbs.stocks' }, {}, undefined, i18n.t)).toBe('หุ้น')
  })
})
