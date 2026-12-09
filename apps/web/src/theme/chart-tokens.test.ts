import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(import.meta.dirname, '../index.css'), 'utf8')

/** The declarations of the first `:root {` block and of the `.dark {` block, as name to oklch triple. */
function tokens(selector: ':root' | '.dark'): Map<string, [number, number, number]> {
  const start = css.indexOf(`${selector} {`)
  const block = css.slice(start, css.indexOf('}', start))
  const out = new Map<string, [number, number, number]>()
  for (const m of block.matchAll(/--([\w-]+):\s*oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/g)) out.set(m[1]!, [Number(m[2]), Number(m[3]), Number(m[4])])
  return out
}

/** oklch to linear sRGB, clipped, then relative luminance (WCAG). */
function luminance([L, C, h]: [number, number, number]): number {
  const a = C * Math.cos((h * Math.PI) / 180)
  const b = C * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const clip = (x: number) => Math.min(1, Math.max(0, x))
  const r = clip(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)
  const g = clip(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)
  const bl = clip(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl
}
const ratio = (a: [number, number, number], b: [number, number, number]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}
const lab = ([L, C, h]: [number, number, number]) => [L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)] as const
const distance = (a: [number, number, number], b: [number, number, number]) => {
  const [p, q] = [lab(a), lab(b)]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

const SLICES = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `chart-${n}`)

describe.each([[':root' as const], ['.dark' as const]])('chart tokens in %s (portfolios v1.2 NFR-004)', (scheme) => {
  const t = tokens(scheme)
  const card = t.get('card')!

  it(`TC-U-2220 --chart-1..8 and --muted-foreground reach 3:1 against --card (${scheme})`, () => {
    expect(card).toBeDefined()
    for (const name of [...SLICES, 'muted-foreground']) {
      const value = t.get(name)
      expect(value, name).toBeDefined()
      expect(ratio(value!, card), `${name} on card`).toBeGreaterThanOrEqual(3)
    }
  })

  it(`TC-U-2221 the eight chart hues are at least 0.08 apart in OKLab (${scheme})`, () => {
    let pairs = 0
    for (let i = 0; i < SLICES.length; i++) {
      for (let j = i + 1; j < SLICES.length; j++) {
        pairs++
        expect(distance(t.get(SLICES[i]!)!, t.get(SLICES[j]!)!), `${SLICES[i]} and ${SLICES[j]}`).toBeGreaterThanOrEqual(0.08)
      }
    }
    expect(pairs).toBe(28)
  })

  it(`the theme maps every chart token to a colour utility (${scheme})`, () => {
    for (const name of SLICES) expect(css).toContain(`--color-${name}: var(--${name});`)
  })
})
