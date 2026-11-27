import { LENS_LABELS, LENS_VALUES } from '@investhesis/domain'
import { describe, expect, it } from 'vitest'
import { i18n, resources } from '@/i18n/i18n'
import { lensLabels } from '@/i18n/labels'

describe('lens labels', () => {
  it('TC-U-1030 lens values translate and fall back to the stored text', async () => {
    await i18n.changeLanguage('th')
    const labels = lensLabels(i18n.t)
    expect([
      labels.lensValue('gicsSector', 'Information Technology'),
      labels.lensValue('setIndustryGroup', 'Agro & Food Industry'),
      labels.lensValue('moat', 'Pricing power'),
    ]).toEqual(['เทคโนโลยีสารสนเทศ', 'เกษตรและอุตสาหกรรมอาหาร', 'Pricing power'])
    expect(labels.lensName('moat')).toBe('ความได้เปรียบเชิงแข่งขัน (Moat)')
    expect(labels.notSet).toBe('ไม่ระบุ')
    expect(labels.thesisType('review')).toBe('ทบทวน')
    expect(labels.holdingState('heldUnknown')).toBe('ถือ ไม่ทราบจำนวน')
    await i18n.changeLanguage('en')
    expect(lensLabels(i18n.t).lensValue('gicsSector', 'Information Technology')).toBe('Information Technology')
    expect(lensLabels(i18n.t).lensName('gicsSector')).toBe('Sector (GICS)')
  })

  it('TC-U-1031 every domain lens value and name has both labels and a safe key', () => {
    const count = Object.values(LENS_VALUES).reduce((n, values) => n + values.length, 0)
    expect(count).toBe(65)
    expect(Object.keys(LENS_LABELS)).toHaveLength(16)
    for (const lng of ['en', 'th'] as const) {
      const lenses = resources[lng].lenses as unknown as {
        names: Record<string, string>
        values: Record<string, Record<string, string>>
      }
      for (const lens of Object.keys(LENS_LABELS)) expect(lenses.names[lens], `${lng} name ${lens}`).toBeTruthy()
      for (const [lens, values] of Object.entries(LENS_VALUES)) {
        for (const value of values) {
          expect(value).not.toMatch(/[.:]/)
          expect(lenses.values[lens]?.[value], `${lng} ${lens}/${value}`).toBeTruthy()
        }
      }
      expect(lenses.names.gicsSector).toBeTruthy()
    }
  })

  it('TC-U-1031 English labels equal the domain text', () => {
    const labels = lensLabels(i18n.t)
    for (const [lens, text] of Object.entries(LENS_LABELS)) expect(labels.lensName(lens as keyof typeof LENS_LABELS)).toBe(text)
    for (const [lens, values] of Object.entries(LENS_VALUES)) {
      for (const value of values) expect(labels.lensValue(lens, value)).toBe(value)
    }
  })
})
