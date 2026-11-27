import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatDay, formatInstantDay } from '@/lib/format-date'

describe('format-date', () => {
  it('TC-U-1036 formats a day per language from the text', () => {
    const input = ['2026-11-27', '2026-01-05', '2026-13-01']
    expect(input.map((d) => formatDay(d, 'en'))).toEqual(['27 Nov 2026', '5 Jan 2026', '2026-13-01'])
    expect(input.map((d) => formatDay(d, 'th'))).toEqual(['27 พ.ย. 2026', '5 ม.ค. 2026', '2026-13-01'])
  })

  it('TC-U-1036 never builds a Date for YYYY-MM-DD input and rejects impossible days', () => {
    const real = globalThis.Date
    const spy = vi.fn(() => {
      throw new Error('Date used')
    })
    vi.stubGlobal('Date', spy)
    try {
      expect(formatDay('2026-02-28', 'en')).toBe('28 Feb 2026')
      expect(formatDay('2026-02-30', 'en')).toBe('2026-02-30')
      expect(formatDay('not a date', 'th')).toBe('not a date')
    } finally {
      vi.stubGlobal('Date', real)
    }
    expect(formatDay('2024-02-29', 'th')).toBe('29 ก.พ. 2024')
    expect(formatDay('2026-02-29', 'th')).toBe('2026-02-29')
  })
})

describe('format-date instants', () => {
  const zone = process.env.TZ
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  })

  it('TC-U-1037 uses the browser zone and the CE year in Thai', () => {
    process.env.TZ = 'Asia/Bangkok'
    expect(formatInstantDay('2026-12-31T18:30:00.000Z', 'th')).toBe('1 ม.ค. 2027')
    expect(formatInstantDay('2026-12-31T18:30:00.000Z', 'en')).toBe('1 Jan 2027')
    process.env.TZ = 'UTC'
    expect(formatInstantDay('2026-12-31T18:30:00.000Z', 'en')).toBe('31 Dec 2026')
    expect(formatInstantDay('nonsense', 'en')).toBe('nonsense')
  })
})
