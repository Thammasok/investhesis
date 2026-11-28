import { parseSync } from 'oxc-parser'

export type AllowedLiteral = {
  /** Path relative to `src/`, forward slashes. */
  file: string
  /** The literal exactly as the scan reports it (trimmed). */
  text: string
  /** Why this text is not translated. */
  reason: string
}

export type LiteralFinding = { file: string; line: number; kind: string; text: string }

/** Attributes whose string value is shown to, or read out for, the user. */
const TEXT_ATTRIBUTES = new Set(['aria-label', 'aria-description', 'placeholder', 'title', 'alt'])
const TOAST_METHODS = new Set(['success', 'error', 'info', 'warning', 'message', 'loading'])

// oxc's ESTree output is walked generically; only the few node shapes below are read.
type Node = { type: string; start: number; [key: string]: unknown }
const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string'

const hasLetters = (text: string) => /[A-Za-z]/.test(text)
const squash = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The static text of a string literal or a template literal without expressions' text; otherwise `undefined`. */
function staticText(node: unknown): string | undefined {
  if (!isNode(node)) return undefined
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node.type === 'TemplateLiteral') {
    const quasis = node.quasis as { value: { cooked: string | null } }[]
    return quasis.map((q) => q.value.cooked ?? '').join(' ')
  }
  return undefined
}

function isToastCallee(callee: unknown): boolean {
  if (!isNode(callee)) return false
  if (callee.type === 'Identifier') return callee.name === 'toast'
  if (callee.type !== 'MemberExpression') return false
  const object = callee.object as Node
  const property = callee.property as Node
  return (
    object.type === 'Identifier' &&
    object.name === 'toast' &&
    property.type === 'Identifier' &&
    TOAST_METHODS.has(String(property.name))
  )
}

/**
 * Finds user-visible English in a source file (ADR-010): JSX text, string literals in `aria-label`,
 * `placeholder`, `title` and `alt`, string literals as JSX children, and the first argument of
 * `toast*`. Text that goes through `t()` is an expression, so it never matches. Literals in
 * `allow` (same file, same text) are not reported.
 */
export function scanSource(source: string, file: string, allow: readonly AllowedLiteral[] = []): LiteralFinding[] {
  const { program, errors } = parseSync(file, source, { lang: file.endsWith('.tsx') ? 'tsx' : 'ts' })
  if (errors.length > 0) throw new Error(`${file}: ${errors[0]?.message ?? 'parse error'}`)

  const lineStarts = [0]
  for (let i = 0; i < source.length; i++) if (source[i] === '\n') lineStarts.push(i + 1)
  const lineOf = (offset: number) => {
    let low = 0
    let high = lineStarts.length - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if ((lineStarts[mid] ?? 0) <= offset) low = mid
      else high = mid - 1
    }
    return low + 1
  }

  const found: LiteralFinding[] = []
  const report = (node: Node, kind: string, raw: string) => {
    const text = squash(raw)
    if (!hasLetters(text)) return
    if (allow.some((a) => a.file === file && a.text === text)) return
    found.push({ file, line: lineOf(node.start), kind, text })
  }

  const visit = (node: unknown, parent?: Node): void => {
    if (Array.isArray(node)) {
      for (const child of node) visit(child, parent)
      return
    }
    if (!isNode(node)) return
    if (node.type === 'JSXText') report(node, 'jsx-text', String(node.value))
    else if (node.type === 'JSXExpressionContainer' && parent && (parent.type === 'JSXElement' || parent.type === 'JSXFragment')) {
      const text = staticText(node.expression)
      if (text !== undefined) report(node, 'jsx-string', text)
    } else if (node.type === 'JSXAttribute') {
      const name = node.name as Node
      if (name.type === 'JSXIdentifier' && TEXT_ATTRIBUTES.has(String(name.name))) {
        const value = node.value
        const direct = staticText(value)
        const wrapped = isNode(value) && value.type === 'JSXExpressionContainer' ? staticText(value.expression) : undefined
        const text = direct ?? wrapped
        if (text !== undefined) report(node, `attribute ${String(name.name)}`, text)
      }
    } else if (node.type === 'CallExpression' && isToastCallee(node.callee)) {
      const first = (node.arguments as unknown[])[0]
      const text = staticText(first)
      if (text !== undefined && isNode(first)) report(first, 'toast', text)
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'type' || key === 'start' || key === 'end') continue
      visit(value, node)
    }
  }
  visit(program)
  return found.sort((a, b) => a.line - b.line)
}
