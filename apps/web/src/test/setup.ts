import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { i18n, initI18n } from '@/i18n/i18n'

// Every test starts in English (ADR-012); a test that wants Thai uses renderInThai or withLanguage.
await initI18n('en')
document.documentElement.lang = 'en'

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('en')
  document.documentElement.lang = 'en'
})

// jsdom has no matchMedia; the sidebar reads it (hooks/use-mobile.ts). Desktop width by default.
vi.stubGlobal(
  'matchMedia',
  (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }),
)

// jsdom has no ResizeObserver; Radix poppers (tooltip, dropdown) use it, and which test renders one
// under load is timing dependent, so a missing stub made the suite flaky.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

// jsdom has no scrollIntoView; cmdk (the add-to-list picker) scrolls the highlighted option into view.
Element.prototype.scrollIntoView = () => {}

// jsdom lacks the pointer-capture API that Radix Select reads when it opens.
Element.prototype.hasPointerCapture = () => false
Element.prototype.setPointerCapture = () => {}
Element.prototype.releasePointerCapture = () => {}
