/**
 * A `matchMedia` for a viewport `width` px wide: `(min-width: N px)` and `(max-width: N px)` are answered
 * from it, anything else (colour scheme, reduced motion) does not match. `test/setup.ts` installs
 * `mediaAt(1024)`; a test picks another width with `vi.stubGlobal('matchMedia', mediaAt(360))`.
 */
export function mediaAt(width: number) {
  return (query: string): MediaQueryList => {
    const min = /min-width:\s*(\d+)px/.exec(query)
    const max = /max-width:\s*(\d+)px/.exec(query)
    const matches = min ? width >= Number(min[1]) : max ? width <= Number(max[1]) : false
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }
  }
}
