import { afterEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import {
  applyLanguage,
  detectLanguage,
  LANGUAGE_STORAGE_KEY,
  readStoredLanguage,
  storeLanguage,
} from '@/i18n/language'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  document.documentElement.lang = ''
})

describe('language detection', () => {
  it('TC-U-1010 a stored language wins over the browser', () => {
    expect(detectLanguage({ stored: 'en', languages: ['th-TH', 'en-US'] })).toBe('en')
  })

  it('TC-U-1011 Thai before English in the browser picks Thai', () => {
    const cases: [string[], string][] = [
      [['th-TH', 'en-US'], 'th'],
      [['th'], 'th'],
      [['fr-FR', 'th', 'en'], 'th'],
      [['en-GB', 'th-TH'], 'en'],
      [['fr-FR'], 'en'],
      [[], 'en'],
    ]
    for (const [languages, expected] of cases) {
      expect(detectLanguage({ stored: null, languages })).toBe(expected)
    }
  })

  it('TC-U-1012 an invalid stored value is ignored', () => {
    for (const stored of ['TH', 'jp', '', null]) {
      expect(detectLanguage({ stored, languages: ['th'] })).toBe('th')
    }
  })
})

describe('language storage', () => {
  it('TC-U-1013 storage that throws is survived', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(readStoredLanguage()).toBeNull()
    expect(() => storeLanguage('th')).not.toThrow()
  })

  it('TC-U-1014 applyLanguage updates i18next, html lang and storage', async () => {
    expect(i18n.language).toBe('en')
    await applyLanguage('th')
    expect(i18n.language).toBe('th')
    expect(document.documentElement.lang).toBe('th')
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('th')
  })
})
