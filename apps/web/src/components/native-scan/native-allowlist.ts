import type { AllowedNative } from '@/components/native-scan/native-element-scan'

/**
 * Native elements the scan accepts (`native-element-scan.test.ts`, `.claude/rules/web-ui.md`). An entry is either a
 * case shadcn/ui does not fit, with the reason, or an element built before the rule (2026-12-15), marked "as built":
 * those are not judged yet, and the entry goes when the element moves to the shadcn component.
 */
const AS_BUILT = 'as built before the shadcn-first rule (2026-12-15); not reviewed yet'

export const NATIVE_ALLOWLIST: readonly AllowedNative[] = [
  { file: 'components/data-table/data-table.tsx', tag: 'table', count: 1, reason: "The shared data table owns its scroll box (focusable region, pinned columns); shadcn's Table wraps the table in a second scroll container. The rows and cells are the shadcn parts." },
  { file: 'features/imports/components/drop-zone.tsx', tag: 'label', count: 1, reason: 'A file drop zone: the label is the drop target around a hidden file input; shadcn/ui has no drop zone.' },
  { file: 'features/imports/components/drop-zone.tsx', tag: 'input', count: 1, reason: 'The hidden file input of the drop zone (sr-only, type="file").' },
  { file: 'features/financials/components/financials-drop-zone.tsx', tag: 'label', count: 1, reason: 'A file drop zone: the label is the drop target around a hidden file input; shadcn/ui has no drop zone.' },
  { file: 'features/financials/components/financials-drop-zone.tsx', tag: 'input', count: 1, reason: 'The hidden file input of the drop zone (sr-only, type="file").' },
  { file: 'features/stocks/components/tag-input.tsx', tag: 'input', count: 1, reason: 'The borderless text field inside the tag box, which draws the border and ring itself; an Input would add its own.' },
  { file: 'features/notes/components/note-row.tsx', tag: 'button', count: 1, reason: `A whole list row as one button with a multi-line layout; ${AS_BUILT}.` },
  { file: 'features/stock-filters/filter-toolbar.tsx', tag: 'button', count: 1, reason: `The remove button inside an active-filter badge (the tag input uses Button for the same part); ${AS_BUILT}.` },
  { file: 'features/chains/components/add-stocks-dialog.tsx', tag: 'input', count: 1, reason: `The search field with a leading icon (InputGroup could carry it); ${AS_BUILT}.` },
  { file: 'features/relations/components/paste-dialog.tsx', tag: 'label', count: 2, reason: `Labels wrapping a Checkbox and its text (Label could carry them); ${AS_BUILT}.` },
]
