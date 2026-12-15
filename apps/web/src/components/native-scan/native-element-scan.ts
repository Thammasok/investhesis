import { parseSync } from 'oxc-parser'

/**
 * Native elements that shadcn/ui covers in this app, and the component to use instead (`.claude/rules/web-ui.md`,
 * PROC-R13). Only elements whose component is installed in `components/ui/` are listed; the test checks that.
 */
export const NATIVE_TO_SHADCN = {
  button: { use: 'Button', file: 'button' },
  input: { use: 'Input', file: 'input' },
  select: { use: 'Select', file: 'select' },
  textarea: { use: 'Textarea', file: 'textarea' },
  label: { use: 'Label', file: 'label' },
  table: { use: 'Table', file: 'table' },
  dialog: { use: 'Dialog', file: 'dialog' },
} as const

export type NativeFinding = { file: string; line: number; tag: string; use: string }

export type AllowedNative = {
  /** Path relative to `src/`, forward slashes. */
  file: string
  tag: keyof typeof NATIVE_TO_SHADCN
  /** How many of this element the file has. One more is reported, one fewer makes the entry stale. */
  count: number
  /** Why shadcn/ui does not fit here, or that the element was built before the rule and awaits review. */
  reason: string
}

// oxc's ESTree output is walked generically; only JSX opening elements are read.
type Node = { type: string; start: number; [key: string]: unknown }
const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && typeof (value as Node).type === 'string'

/** Every lowercase JSX element of the source that `NATIVE_TO_SHADCN` names, in source order. */
export function scanNativeElements(source: string, file: string): NativeFinding[] {
  const { program, errors } = parseSync(file, source, { lang: 'tsx' })
  if (errors.length > 0) throw new Error(`${file}: ${errors[0]?.message ?? 'parse error'}`)
  const lineOf = (offset: number) => source.slice(0, offset).split('\n').length

  const found: NativeFinding[] = []
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const child of node) visit(child)
      return
    }
    if (!isNode(node)) return
    if (node.type === 'JSXOpeningElement') {
      const name = node.name as Node
      const tag = name.type === 'JSXIdentifier' ? String(name.name) : ''
      if (Object.hasOwn(NATIVE_TO_SHADCN, tag)) found.push({ file, line: lineOf(node.start), tag, use: NATIVE_TO_SHADCN[tag as keyof typeof NATIVE_TO_SHADCN].use })
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'type' || key === 'start' || key === 'end') continue
      visit(value)
    }
  }
  visit(program)
  return found.sort((a, b) => a.line - b.line)
}

/**
 * The findings no allowlist entry explains. An entry explains the uses of its tag in its file only when their number
 * is exactly its `count`, so adding a second native element to an allowed file reports both.
 */
export function unexplained(findings: readonly NativeFinding[], allow: readonly AllowedNative[]): NativeFinding[] {
  return findings.filter((f) => {
    const entry = allow.find((a) => a.file === f.file && a.tag === f.tag)
    return !entry || findings.filter((g) => g.file === f.file && g.tag === f.tag).length !== entry.count
  })
}
