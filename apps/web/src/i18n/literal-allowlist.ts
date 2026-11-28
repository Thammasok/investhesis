import type { AllowedLiteral } from '@/i18n/literal-scan'

/**
 * Text the scan finds that is meant to stay as it is in every language. Keep it short: a new entry
 * needs a reason, and the ceiling is checked in `literal-scan.test.ts`.
 */
export const LITERAL_ALLOWLIST: readonly AllowedLiteral[] = [
  {
    file: 'features/concentration/components/settings-dialog.tsx',
    text: 'THB',
    reason: 'ISO currency code beside the rate input; currency codes are the same in every language (FR-011).',
  },
]
