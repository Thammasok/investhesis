import { describe, expect, it } from 'vitest'
import { clampPage, pagePairs, readPage } from './page-address'

describe('page address', () => {
  it('TC-U-2104 readPage reads the page parameter, with a note for a bad value or two values', () => {
    const read = (query: string) => readPage(new URLSearchParams(query), 'page')
    expect(read('')).toEqual({ page: 1, note: null })
    expect(read('page=1')).toEqual({ page: 1, note: null })
    expect(read('page=3')).toEqual({ page: 3, note: null })
    for (const raw of ['0', '-2', '2.5', 'abc', '', '03', '99999999999999999999']) {
      expect(read(`page=${raw}`)).toEqual({ page: 1, note: { kind: 'badPage', raw } })
    }
    expect(read('page=2&page=3')).toEqual({ page: 1, note: { kind: 'pageTwice' } })
    // Its own name only: another table's page is not this one.
    expect(readPage(new URLSearchParams('page=4'), 'tpage')).toEqual({ page: 1, note: null })
  })

  it('TC-U-2105 pagePairs writes nothing for page 1', () => {
    expect(pagePairs(1, 'tpage')).toEqual([])
    expect(pagePairs(4, 'tpage')).toEqual([['tpage', '4']])
  })

  it('TC-U-2106 clampPage notes an address problem but not a shrink', () => {
    expect(clampPage(9, 120, 50, false)).toEqual({ pageIndex: 2, note: { kind: 'pagePastEnd', page: 9, last: 3 }, rewrite: null })
    expect(clampPage(3, 100, 50, true)).toEqual({ pageIndex: 1, note: null, rewrite: 2 })
    expect(clampPage(2, 0, 50, false)).toEqual({ pageIndex: 0, note: null, rewrite: null })
    expect(clampPage(3, 101, 50, false)).toEqual({ pageIndex: 2, note: null, rewrite: null })
  })
})
