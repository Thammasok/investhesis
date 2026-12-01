import { describe, expect, it } from 'vitest'
import type { Chain } from '@investhesis/domain'
import { chainGraphSearch, readChainsView, selectChain } from './chains-model'

const chain = (key: string, count: number): Chain => ({
  id: key,
  key,
  title: key,
  description: null,
  order: 0,
  count,
  held: 0,
  value: '0.00',
  leftOut: { noAmount: 0, needsRate: 0 },
  areas: [],
})
const chains = [chain('ai & semis', 8), chain('oil & gas', 4)]
const p = (s: string) => new URLSearchParams(s)

describe('readChainsView', () => {
  it('TC-U-1104 view defaults to lanes and reads graph', () => {
    const a = readChainsView(p(''), [])
    const b = readChainsView(p('view=graph'), [])
    expect([a.view, a.notes]).toEqual(['lanes', []])
    expect([b.view, b.notes]).toEqual(['graph', []])
  })

  it('TC-U-1105 a bad view falls back to lanes with one note', () => {
    const r = readChainsView(p('view=tree&scope=held'), [])
    expect(r.view).toBe('lanes')
    expect(r.scope).toBe('held')
    expect(r.notes).toEqual(['Unknown view "tree", showing lanes.'])
  })

  it('TC-U-1106 chain param is read raw and decoded', () => {
    expect(readChainsView(p('chain=ai%20%26%20semis'), []).chain).toBe('ai & semis')
    expect(readChainsView(p(''), []).chain).toBeNull()
  })
})

describe('selectChain', () => {
  it('TC-U-1107 picks the first chain when no key is given', () => {
    expect(selectChain(chains, null)).toEqual({ chain: chains[0], notInView: false })
  })
  it('TC-U-1108 finds the keyed chain', () => {
    expect(selectChain(chains, 'oil & gas')).toEqual({ chain: chains[1], notInView: false })
  })
  it('TC-U-1109 a key not in view falls back with notInView', () => {
    expect(selectChain(chains, 'ev')).toEqual({ chain: chains[0], notInView: true })
  })
  it('TC-U-1110 no chains gives null', () => {
    expect(selectChain([], 'ev')).toEqual({ chain: null, notInView: false })
  })
})

describe('chainGraphSearch', () => {
  it('TC-U-1111 keeps other params and leaves defaults out', () => {
    const params = p('scope=held&market=TH&view=graph&chain=ev')
    expect(chainGraphSearch(params, { view: 'lanes' }, 'ai & semis')).toBe('scope=held&market=TH&chain=ev')
    expect(chainGraphSearch(params, { chain: 'ai & semis' }, 'ai & semis')).toBe('scope=held&market=TH&view=graph')
    expect(chainGraphSearch(params, { chain: 'oil & gas' }, 'ai & semis')).toBe(
      'scope=held&market=TH&view=graph&chain=oil%20%26%20gas',
    )
    expect(chainGraphSearch(p('scope=held'), { view: 'graph' })).toBe('scope=held&view=graph')
  })
})
