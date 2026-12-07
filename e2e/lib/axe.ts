import { test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const RULE = 'color-contrast'

/**
 * The axe builder every a11y walker uses. `color-contrast` is left out of the results by the owner's
 * decision of 2026-12-07: the palette of 18f0a7f (mint primary, sidebar text at 70 %, pale destructive)
 * fails AA in six token uses (text-primary 1.53:1 light and 2.4:1 dark, sidebar label 2.74:1 and 3.21:1,
 * destructive 4.48:1 and 1.16:1) and the owner chose to relax the checks rather than retune the colours.
 * Every other axe rule still runs. (`disableRules` is not enough: axe ignores it when `withTags` sets
 * `runOnly`, so the rule's results are dropped here.) Use the plain builder again once the tokens are retuned.
 */
export default class Axe extends AxeBuilder {
  override async analyze(): ReturnType<AxeBuilder['analyze']> {
    const results = await super.analyze()
    const keep = <T extends { id: string }>(list: T[]) => list.filter((r) => r.id !== RULE)
    return { ...results, violations: keep(results.violations), incomplete: keep(results.incomplete) }
  }
}

/** The reason shown for every measured-contrast block skipped under the same owner decision (see `Axe`). */
export const CONTRAST_RELAXED = 'owner decision 2026-12-07: the palette of 18f0a7f fails AA; contrast measurements are skipped until the tokens are retuned'

/** A measured ratio under the same owner decision: it is recorded as an annotation on the test, not asserted. */
export function recordContrast(label: string, ratio: number, min: number): void {
  test.info().annotations.push({ type: 'contrast-relaxed', description: `${label}: ${ratio.toFixed(2)}:1 (minimum ${min}:1 not enforced; ${CONTRAST_RELAXED})` })
}
