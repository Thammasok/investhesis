import type { AllowedNative } from '@/components/native-scan/native-element-scan'

/**
 * Native elements the scan accepts (`native-element-scan.test.ts`, `.claude/rules/web-ui.md`): the cases shadcn/ui
 * does not fit, each with its reason. The four elements that were only "as built" before the rule moved to the
 * shadcn components on 2026-12-15; a new entry needs a reason of the same kind as the ones below.
 */

export const NATIVE_ALLOWLIST: readonly AllowedNative[] = [
  { file: 'components/data-table/data-table.tsx', tag: 'table', count: 1, reason: "The shared data table owns its scroll box (focusable region, pinned columns); shadcn's Table wraps the table in a second scroll container. The rows and cells are the shadcn parts." },
  { file: 'features/imports/components/drop-zone.tsx', tag: 'label', count: 1, reason: 'A file drop zone: the label is the drop target around a hidden file input; shadcn/ui has no drop zone.' },
  { file: 'features/imports/components/drop-zone.tsx', tag: 'input', count: 1, reason: 'The hidden file input of the drop zone (sr-only, type="file").' },
  { file: 'features/financials/components/financials-drop-zone.tsx', tag: 'label', count: 1, reason: 'A file drop zone: the label is the drop target around a hidden file input; shadcn/ui has no drop zone.' },
  { file: 'features/financials/components/financials-drop-zone.tsx', tag: 'input', count: 1, reason: 'The hidden file input of the drop zone (sr-only, type="file").' },
  { file: 'features/stocks/components/tag-input.tsx', tag: 'input', count: 1, reason: 'The borderless text field inside the tag box, which draws the border and ring itself; an Input would add its own.' },
]
