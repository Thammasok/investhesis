import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { readScope, stocksInScope, scopeName } from '@/features/stock-filters/scope'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { favoriteOverlay } from './favorite-overlay'

beforeEach(() => favoriteOverlay.reset())

const star = makeStock({ id: 'm', ticker: 'MSFT', name: 'Microsoft', favorite: true })
const plain = makeStock({ id: 'a', ticker: 'AAPL', name: 'Apple' })
const api = (items = [plain, star]) =>
  new StubApi({ 'GET /stocks': { items }, 'GET /lists': { items: [] }, 'GET /settings': DEFAULT_SETTINGS })
const nav = () => screen.getByRole('navigation', { name: 'Main' })

describe('favorites scope, sidebar and empty states', () => {
  it('scope: favorites is read, keeps starred stocks and has a name', () => {
    expect(readScope(new URLSearchParams('scope=favorites'), []).scope).toBe('favorites')
    expect(stocksInScope([plain, star], 'favorites').map((s) => s.ticker)).toEqual(['MSFT'])
    expect(scopeName({ scope: 'favorites', list: null })).toBe('favorite stocks')
  })

  it('the sidebar has Favorites after Stocks and marks it active, not Stocks, on ?favorite=yes', async () => {
    renderApp('/stocks?favorite=yes', api())
    await screen.findByRole('table')
    const links = within(nav()).getAllByRole('link')
    expect(links.slice(0, 2).map((l) => l.textContent)).toEqual(['Stocks', 'Favorites'])
    expect(within(nav()).getByRole('link', { name: 'Favorites' })).toHaveAttribute('href', '/stocks?favorite=yes')
    expect(within(nav()).getByRole('link', { name: 'Favorites' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav()).getByRole('link', { name: 'Stocks' })).not.toHaveAttribute('aria-current', 'page')
  })

  it('Stocks stays active on plain /stocks, and Favorites is not', async () => {
    renderApp('/stocks', api())
    await screen.findByRole('table')
    expect(within(nav()).getByRole('link', { name: 'Stocks' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav()).getByRole('link', { name: 'Favorites' })).not.toHaveAttribute('aria-current', 'page')
  })

  it('?favorite=yes lists only starred stocks', async () => {
    renderApp('/stocks?favorite=yes', api())
    await screen.findByRole('table')
    expect(screen.getByRole('link', { name: 'MSFT' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'AAPL' })).not.toBeInTheDocument()
  })

  it('?favorite=yes with nothing starred says so, and Clear filters brings the table back', async () => {
    renderApp('/stocks?favorite=yes', api([plain]))
    expect(await screen.findByRole('heading', { level: 2, name: 'No favorites yet' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })

  it('starred stocks hidden by another filter get the generic no-match text', async () => {
    renderApp('/stocks?favorite=yes&q=zzz', api())
    expect(await screen.findByRole('heading', { level: 2, name: 'No stocks match' })).toBeInTheDocument()
  })

  it('unstarring on the favorites view takes the row out and moves focus to the next star', async () => {
    renderApp('/stocks?favorite=yes', api([star, makeStock({ id: 'z', ticker: 'ZZZ', favorite: true })]))
    await userEvent.click(await screen.findByRole('button', { name: 'Favorite MSFT' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'MSFT' })).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Favorite ZZZ' })).toHaveFocus())
  })

  it('/concentration with the favorites scope and no star shows the empty card with a link to /stocks', async () => {
    renderApp('/concentration?scope=favorites', api([plain]))
    expect(await screen.findByText(/No stock is starred yet/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Press the star/ })).toHaveAttribute('href', '/stocks')
  })

  it('/concentration with the favorites scope groups only starred stocks', async () => {
    renderApp('/concentration?scope=favorites', api())
    await screen.findByRole('table')
    expect(screen.getByRole('combobox', { name: 'Scope' })).toHaveTextContent('Favorites (1)')
  })

  it('/chains with the favorites scope and no star shows the empty card', async () => {
    renderApp('/chains?scope=favorites', api([plain]))
    expect(await screen.findByText(/No stock is starred yet/)).toBeInTheDocument()
  })
})
