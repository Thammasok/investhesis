import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DATA_TABLE_STORAGE_KEY, getPrefs, parsePrefs, resetPrefsForTests } from './data-table-store'
import { useDataTablePrefs } from './use-data-table'

const DEFAULTS = { pageSize: 50, hidden: {} }

afterEach(() => vi.restoreAllMocks())

describe('data table preferences', () => {
  it('TC-U-2107 the store reads only what it understands', () => {
    expect(parsePrefs(null)).toEqual(DEFAULTS)
    expect(parsePrefs('not json')).toEqual(DEFAULTS)
    expect(parsePrefs('{"v":1,"pageSize":70,"hidden":{"stocks":["size",3],"other":["x"]}}')).toEqual({ pageSize: 50, hidden: { stocks: ['size'] } })
    expect(parsePrefs('{"v":2,"pageSize":25}')).toEqual(DEFAULTS)
    expect(parsePrefs('{"v":1,"pageSize":100,"hidden":"no"}')).toEqual({ pageSize: 100, hidden: {} })

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    resetPrefsForTests()
    expect(getPrefs()).toEqual(DEFAULTS)
  })

  it('TC-U-2108 page size and hidden columns are saved, and another tab reaches this one', () => {
    const { result } = renderHook(() => useDataTablePrefs('holdings'))
    act(() => result.current.setPageSize(100))
    act(() => result.current.setHidden(['weight']))
    expect(JSON.parse(localStorage.getItem(DATA_TABLE_STORAGE_KEY) as string)).toEqual({ v: 1, pageSize: 100, hidden: { holdings: ['weight'] } })
    expect(result.current.pageSize).toBe(100)
    expect(result.current.hidden).toEqual(['weight'])

    act(() => {
      const raw = JSON.stringify({ v: 1, pageSize: 25, hidden: { holdings: ['weight'] } })
      localStorage.setItem(DATA_TABLE_STORAGE_KEY, raw)
      window.dispatchEvent(new StorageEvent('storage', { key: DATA_TABLE_STORAGE_KEY, newValue: raw }))
    })
    expect(result.current.pageSize).toBe(25)

    act(() => result.current.resetHidden())
    expect(result.current.hidden).toEqual([])
  })

  it('TC-U-2108 a blocked storage still applies the choice for this page', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const { result } = renderHook(() => useDataTablePrefs('stocks'))
    act(() => result.current.setPageSize(25))
    expect(result.current.pageSize).toBe(25)
  })
})
