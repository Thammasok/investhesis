import { describe, expect, it } from 'vitest'
import { normaliseLinkAddress } from './link-address'

describe('normaliseLinkAddress', () => {
  it.each([
    ['ir.adobe.com', 'https://ir.adobe.com'],
    ['  https://example.com/a?b=1 ', 'https://example.com/a?b=1'],
    ['HTTP://Example.com', 'HTTP://Example.com'],
    ['mailto:ir@example.com', 'mailto:ir@example.com'],
    ['ir@example.com', 'mailto:ir@example.com'],
  ])('TC-U-2815 %s is saved as %s', (typed, saved) => {
    expect(normaliseLinkAddress(typed)).toBe(saved)
  })

  it.each(['javascript:alert(1)', 'JaVaScript:alert(1)', 'data:text/html,x', 'ftp://example.com', 'file:///etc/passwd', '', '   ', 'a b.com', 'http://'])(
    'TC-U-2815 %j is refused',
    (typed) => {
      expect(normaliseLinkAddress(typed)).toBeNull()
    },
  )
})
