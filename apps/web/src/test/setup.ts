import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { i18n, initI18n } from '@/i18n/i18n'
import { setTheme, THEME_STORAGE_KEY } from '@/theme/theme'
import { DATA_TABLE_STORAGE_KEY, resetPrefsForTests } from '@/components/data-table/data-table-store'
import { mediaAt } from './media'

// A page test waits on real renders; under the parallel load of `pnpm test` the default 1 s was sometimes not enough (TC-C-720).
// This only lengthens how long a wait that is going to fail keeps polling: a passing wait ends as soon as it is true.
configure({ asyncUtilTimeout: 4000 })

// Every test starts in English (ADR-012); a test that wants Thai uses renderInThai or withLanguage.
await initI18n('en')
document.documentElement.lang = 'en'

// Every test starts in the light scheme with nothing stored (the device default, System, resolves to light in jsdom too).
const resetTheme = () => {
  setTheme('light')
  try {
    localStorage.removeItem(THEME_STORAGE_KEY)
  } catch {
    // Storage may be blocked.
  }
}
resetTheme()

// Every test starts with no data-table preferences (rows per page, hidden columns).
const resetDataTablePrefs = () => {
  try {
    localStorage.removeItem(DATA_TABLE_STORAGE_KEY)
  } catch {
    // Storage may be blocked.
  }
  resetPrefsForTests()
}

afterEach(async () => {
  cleanup()
  resetTheme()
  resetDataTablePrefs()
  // A test may pick another viewport width; the next one starts on the desktop again.
  vi.stubGlobal('matchMedia', mediaAt(1024))
  await i18n.changeLanguage('en')
  document.documentElement.lang = 'en'
})

// jsdom has no matchMedia; the sidebar reads it (hooks/use-mobile.ts), the data tables pin columns
// by width (hooks/use-min-width.ts). A 1024 px desktop by default; `mediaAt(width)` picks another.
vi.stubGlobal('matchMedia', mediaAt(1024))

// jsdom has no ResizeObserver; Radix poppers (tooltip, dropdown) and React Flow use it. React Flow
// measures its nodes from the callback, so observe() calls back once, in a timer, as its testing
// guide does; Radix ignores the entries. The shims below are the guide's (reactflow.dev, testing).
vi.stubGlobal(
  'ResizeObserver',
  class {
    callback: ResizeObserverCallback
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback
    }
    observe(target: Element) {
      // `contentRect` is what Recharts' ResponsiveContainer reads; the size is the element's (inline style, 0 when none).
      const el = target as HTMLElement
      const contentRect = { width: el.offsetWidth || 0, height: el.offsetHeight || 0 }
      setTimeout(() => this.callback([{ target, contentRect } as unknown as ResizeObserverEntry], this), 0)
    }
    unobserve() {}
    disconnect() {}
  },
)

// React Flow reads the zoom from a DOMMatrixReadOnly built from the viewport's transform.
vi.stubGlobal(
  'DOMMatrixReadOnly',
  class {
    m22: number
    constructor(transform?: string) {
      const scale = transform?.match(/scale\(([0-9.]+)\)/)?.[1]
      this.m22 = scale !== undefined ? Number(scale) : 1
    }
  },
)

// jsdom has no layout: take a node's size from its inline style (1 when unset), and give SVG a bbox.
Object.defineProperties(HTMLElement.prototype, {
  offsetHeight: {
    configurable: true,
    get(this: HTMLElement) {
      return parseFloat(this.style.height) || 1
    },
  },
  offsetWidth: {
    configurable: true,
    get(this: HTMLElement) {
      return parseFloat(this.style.width) || 1
    },
  },
})
;(SVGElement.prototype as unknown as { getBBox: () => object }).getBBox = () => ({ x: 0, y: 0, width: 0, height: 0 })

// jsdom has no scrollIntoView; cmdk (the add-to-list picker) scrolls the highlighted option into view.
Element.prototype.scrollIntoView = () => {}

// jsdom lacks the pointer-capture API that Radix Select reads when it opens.
Element.prototype.hasPointerCapture = () => false
Element.prototype.setPointerCapture = () => {}
Element.prototype.releasePointerCapture = () => {}

// ProseMirror (the note editor, Tiptap) measures text through ranges and hit-tests points; jsdom has no layout, so a
// Range has no rects and `document.elementFromPoint` is missing. Empty answers are what it needs to carry on (proved in
// `features/notes/editor/prosemirror-shims.test.tsx`). Defined only when absent, so a test that stubs its own keeps it.
const emptyRect = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON: () => ({}) }
if (!('getClientRects' in Range.prototype)) {
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: () => Object.assign([], { item: () => null }) as unknown as DOMRectList,
  })
}
if (!('getBoundingClientRect' in Range.prototype)) {
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => emptyRect as DOMRect })
}
if (typeof document.elementFromPoint !== 'function') {
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => null })
}
