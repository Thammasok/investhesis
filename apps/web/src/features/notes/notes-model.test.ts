import { describe, expect, it } from 'vitest'
import { keptSearch, notesSearch, readNotesView, stockOptions } from './notes-model'
import { makeNote, summaryOf } from './cases-helpers'

const p = (s: string) => new URLSearchParams(s)

describe('notes address', () => {
  it('TC-U-2830 reads q trimmed and the first stock, drops an unknown stock with one note', () => {
    expect(readNotesView(p('?q=%20grm%20&stock=s2'), ['s1', 's2'])).toEqual({ q: 'grm', stock: 's2', notes: [] })
    expect(readNotesView(p('?stock=abc'), ['s1', 's2'])).toEqual({ q: '', stock: null, notes: ['badStock'] })
    expect(readNotesView(p('?stock=s1&stock=s2'), ['s1', 's2']).stock).toBe('s1')
    expect(readNotesView(p('?stock=s9')).stock).toBe('s9')
  })

  it('TC-U-2830 writes q and stock canonically and keeps other names', () => {
    expect(notesSearch(p('?q=x&stock=s1'), { q: '' })).toBe('stock=s1')
    expect(notesSearch(p('?q=x'), { q: '  grm ', stock: 's2' })).toBe('q=grm&stock=s2')
    expect(notesSearch(p('?stock=s1&stock=s2&utm=1'), { stock: null })).toBe('utm=1')
    expect(keptSearch(p('?q=a&utm=1&stock=s1&stock=s2'))).toBe('?q=a&stock=s1')
    expect(keptSearch(p('?utm=1'))).toBe('')
  })

  it('TC-U-2833 builds the stock options by ticker with counts', () => {
    const a = (id: string, ticker: string) => summaryOf(makeNote({ id, stockId: `s-${ticker}`, stock: { ticker, name: `${ticker} Co`, market: 'US' } }))
    expect(stockOptions([a('1', 'PTT'), a('2', 'ADBE'), a('3', 'PTT')])).toEqual([
      { id: 's-ADBE', ticker: 'ADBE', name: 'ADBE Co', count: 1 },
      { id: 's-PTT', ticker: 'PTT', name: 'PTT Co', count: 2 },
    ])
  })
})
