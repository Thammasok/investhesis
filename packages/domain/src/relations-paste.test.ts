import { describe, expect, it } from 'vitest'
import { NVIDIA_PASTE } from './nvidia-paste.fixture.ts'
import { guessTier2, matchEntry, parsePaste, tickerParts } from './relations-paste.ts'

const ok = (text: string) => {
  const r = parsePaste(text)
  if ('error' in r) throw new Error(`unexpected ${r.error.code}`)
  return r
}
const json = (v: unknown) => JSON.stringify(v)

describe('parsePaste', () => {
  it('TC-U-1511 the owner NVIDIA block maps to entries and watch points', () => {
    const r = ok(NVIDIA_PASTE)
    expect(r.entries).toHaveLength(22)
    expect(r.entries.flatMap((e) => e.errors)).toEqual([])
    expect(r.watchPoints).toHaveLength(4)
    expect(r.watchPoints[0]).toBe('TSMC CoWoS capacity → how many GPUs NVDA can ship')
    expect(r.focalTicker).toBe('NVDA')
    expect(r.ignored).toEqual([])
    const count = (section: string) => r.entries.filter((e) => e.section === section).length
    expect([count('suppliers'), count('tier2'), count('customers'), count('channel'), count('competitors')]).toEqual([7, 1, 8, 3, 3])
    const tsmc = r.entries[0]
    expect([tsmc?.kind, tsmc?.end, tsmc?.criticality, tsmc?.role]).toEqual(['supplies', 'from', 'very_high', 'Wafers + CoWoS packaging'])
    expect(r.entries.filter((e) => e.section === 'channel').every((e) => e.segment === 'oem_channel' && e.end === 'to')).toBe(true)
    const amd = r.entries.find((e) => e.name === 'AMD')
    expect([amd?.kind, amd?.note, amd?.segment]).toEqual(['competes', 'MI300 accelerators', null])
    expect(r.entries.find((e) => e.section === 'tier2')?.relationText).toContain('TSMC/Samsung')
  })

  it('TC-U-1512 invalid JSON reports line and column', () => {
    const r = parsePaste('{\n "suppliers": [\n    {"name": "A"} {"name": "B"}]\n}')
    expect(r).toMatchObject({ error: { code: 'invalidJson', line: 3, column: 19 } })
  })

  it('TC-U-1513 size and entry limits', () => {
    const pad = (bytes: number) => {
      const base = json({ suppliers: [], note: '' })
      return json({ suppliers: [], note: 'x'.repeat(bytes - base.length) })
    }
    expect(parsePaste(pad(102400))).not.toHaveProperty('error')
    expect(parsePaste(pad(102401))).toMatchObject({ error: { code: 'tooLarge' } })
    const many = (n: number) => json({ suppliers: Array.from({ length: n }, (_, i) => ({ name: `S${i}` })) })
    expect(parsePaste(many(200))).not.toHaveProperty('error')
    expect(parsePaste(many(201))).toMatchObject({ error: { code: 'tooManyEntries' } })
  })

  it('TC-U-1514 unknown customer type becomes other with the text kept', () => {
    const r = ok(json({ customers: [{ name: 'X', type: 'telco', note: 'big' }, { name: 'Y', type: 'Hyperscaler' }] }))
    expect([r.entries[0]?.segment, r.entries[0]?.note]).toEqual(['other', 'type: telco\nbig'])
    expect(r.entries[1]?.segment).toBe('hyperscaler')
  })

  it('TC-U-1515 entry errors and ignored keys', () => {
    const r = ok(json({ sources: ['x'], suppliers: [{ ticker: 'A' }, { name: 'B', criticality: 'extreme', weight: 3 }, { name: 'C', weight: 1 }] }))
    expect(r.entries.map((e) => e.errors.map((x) => x.path))).toEqual([['name'], ['criticality'], []])
    expect(r.ignored).toEqual(['sources', 'weight'])
  })

  it('an entry that is not an object is an error on name', () => {
    const r = ok(json({ competitors_or_substitutes: ['AMD'] }))
    expect(r.entries[0]?.errors).toEqual([{ path: 'name', message: 'is required' }])
  })

  it('refuses non-objects and notes bad sections and edges', () => {
    expect(parsePaste('[1]')).toMatchObject({ error: { code: 'notObject' } })
    const r = ok(json({ suppliers: 'x', edges_to_watch: ['ok', 5, 'y'.repeat(301)], focal: 'nvda.bk' }))
    expect(r.problems.map((p) => p.path)).toEqual(['suppliers', 'edges_to_watch.1', 'edges_to_watch.2'])
    expect(r.watchPoints).toEqual(['ok'])
    expect(r.focalTicker).toBe('NVDA')
  })
})

describe('tickerParts and matching', () => {
  it('TC-U-1516 tickerParts splits, normalises and reads .BK', () => {
    const t = (s: string | null) => tickerParts(s).map((p) => (p.market ? `${p.ticker}:${p.market}` : p.ticker))
    expect(t('TSM / 2330.TW')).toEqual(['TSM', '2330.TW'])
    expect(t('ptt.bk')).toEqual(['PTT:TH'])
    expect(t('005930.KS, smsn')).toEqual(['005930.KS', 'SMSN'])
    expect(t(null)).toEqual([])
    expect(t('!!! ###')).toEqual([])
  })

  const stocks = [
    { id: 's1', market: 'US', ticker: 'TSM', name: 'TSMC ADR' },
    { id: 's2', market: 'US', ticker: 'PTT', name: 'PTT US' },
    { id: 's3', market: 'TH', ticker: 'PTT', name: 'PTT' },
  ]
  const companies = [{ id: 'c1', name: 'Samsung Electronics', tickerText: '005930.KS' }]

  it('TC-U-1517 matchEntry prefers one saved stock, then a company, else new', () => {
    const m = (name: string, tickerText: string | null) => matchEntry({ name, tickerText }, stocks, companies)
    expect(m('TSMC', 'TSM / 2330.TW')).toMatchObject({ kind: 'stock', stock: { id: 's1' } })
    expect(m('PTT', 'PTT')).toMatchObject({ kind: 'ambiguous', candidates: [{ id: 's2' }, { id: 's3' }] })
    expect(m('PTT', 'PTT.BK')).toMatchObject({ kind: 'stock', stock: { id: 's3' } })
    expect(m('Samsung', '005930.KS')).toMatchObject({ kind: 'company', company: { id: 'c1' } })
    expect(m('samsung electronics', null)).toMatchObject({ kind: 'company', company: { id: 'c1' } })
    expect(m('Foxconn', '2317.TW')).toEqual({ kind: 'new' })
  })

  it('TC-U-1518 guessTier2 finds suppliers named in the relation text', () => {
    const suppliers = [
      { name: 'TSMC', tickerText: 'TSM / 2330.TW' },
      { name: 'Samsung Electronics', tickerText: '005930.KS' },
      { name: 'Micron', tickerText: 'MU' },
    ]
    const text = 'ขายเครื่อง EUV ให้ TSMC/Samsung (กระทบ NVDA ทางอ้อม)'
    expect(guessTier2({ relationText: text }, suppliers).map((s) => s.name)).toEqual(['TSMC'])
    expect(guessTier2({ relationText: text }, [{ name: 'Samsung', tickerText: null }])).toHaveLength(1)
    expect(guessTier2({ relationText: 'sells TSM wafers' }, suppliers).map((s) => s.name)).toEqual(['TSMC'])
    expect(guessTier2({ relationText: null }, suppliers)).toEqual([])
  })
})
