import { parseSync } from 'oxc-parser'
import { SERIAL_TAG } from './projects.ts'

/**
 * Static check that every E2E test reaching the mock-mode servers is tagged `@serial` (test-speed T-002, TC-A-1202).
 * The mock pair serves one fixed user (`MOCK_USER_ID`), so two such tests side by side would share rows and settings;
 * the `serial` project runs them one at a time. The scan keeps that set from becoming a hand-kept list.
 *
 * A test reaches the mock pair when its own source, or a `test.use` / hook of a `describe` around it (or of the
 * file), names the mock API origin, the mock web port, or a name bound to one of them: a local constant, or an
 * exported helper of `e2e/lib` found by `mockHelpers`.
 */

const BASE_TOKENS = ['MOCK_API_ORIGIN', 'E2E_MOCK_WEB_PORT', '5273', '3100']
const SCOPE_CALLS = new Set(['use', 'beforeEach', 'beforeAll', 'afterEach', 'afterAll'])
const DESCRIBE_MODIFIERS = new Set(['serial', 'parallel', 'only', 'skip', 'fixme'])
const TEST_MODIFIERS = new Set(['only', 'skip', 'fixme', 'fail', 'slow'])

// oxc's ESTree output is walked generically; only the few node shapes below are read.
type Node = { type: string; start: number; end: number; [key: string]: unknown }
const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string'

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const matcher = (names: Iterable<string>) => new RegExp(`\\b(${[...names].map(escape).join('|')})\\b`)

function parse(source: string, file: string): Node {
  const { program, errors } = parseSync(file, source, { lang: 'ts' })
  if (errors.length > 0) throw new Error(`${file}: ${errors[0]?.message ?? 'parse error'}`)
  return program as unknown as Node
}

function children(node: Node): Node[] {
  const out: Node[] = []
  for (const [key, value] of Object.entries(node)) {
    if (key === 'type' || key === 'start' || key === 'end') continue
    if (Array.isArray(value)) for (const v of value) if (isNode(v)) out.push(v)
    if (isNode(value)) out.push(value)
  }
  return out
}

/** `test` → [], `test.describe.serial` → ['describe', 'serial']; anything not rooted at `test` → undefined. */
function testPath(callee: unknown): string[] | undefined {
  if (!isNode(callee)) return undefined
  if (callee.type === 'Identifier') return callee.name === 'test' ? [] : undefined
  if (callee.type !== 'MemberExpression' || callee.computed) return undefined
  const base = testPath(callee.object)
  const property = callee.property as Node
  return base && property.type === 'Identifier' ? [...base, String(property.name)] : undefined
}

function kindOf(call: Node): 'test' | 'describe' | 'scope' | undefined {
  const path = testPath(call.callee)
  if (!path) return undefined
  if (path.length === 0 || (path.length === 1 && TEST_MODIFIERS.has(path[0] as string))) return 'test'
  if (path[0] === 'describe' && path.slice(1).every((p) => DESCRIBE_MODIFIERS.has(p))) return 'describe'
  if (path.length === 1 && SCOPE_CALLS.has(path[0] as string)) return 'scope'
  return undefined
}

function titleOf(node: unknown, source: string): string | undefined {
  if (!isNode(node)) return undefined
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node.type === 'TemplateLiteral') return source.slice(node.start + 1, node.end - 1)
  return undefined
}

function hasSerialTag(details: unknown): boolean {
  if (!isNode(details) || details.type !== 'ObjectExpression') return false
  return (details.properties as Node[]).some((p) => {
    const key = p.key as Node | undefined
    if (p.type !== 'Property' || !key || (key.type === 'Identifier' ? key.name : key.value) !== 'tag') return false
    const value = p.value as Node
    const items = value.type === 'ArrayExpression' ? (value.elements as Node[]) : [value]
    return items.some((v) => isNode(v) && v.type === 'Literal' && v.value === SERIAL_TAG)
  })
}

/**
 * Names bound outside the tests (in the file or a `describe` body) to something that reaches the mock pair, repeated
 * until nothing new is found. A test's own locals are left out: its source is checked whole, and a common name such
 * as `settings` must not mark the other tests.
 */
function mockNames(program: Node, source: string, extra: readonly string[]): Set<string> {
  const names = new Set([...BASE_TOKENS, ...extra])
  const declarators: Node[] = []
  const collect = (n: Node) => {
    if (n.type === 'CallExpression' && kindOf(n) === 'test') return
    if (n.type === 'VariableDeclarator' && isNode(n.id) && n.id.type === 'Identifier' && isNode(n.init)) declarators.push(n)
    for (const child of children(n)) collect(child)
  }
  collect(program)
  for (let grew = true; grew; ) {
    grew = false
    const re = matcher(names)
    for (const d of declarators) {
      const name = String((d.id as Node).name)
      if (!names.has(name) && re.test(source.slice((d.init as Node).start, (d.init as Node).end))) {
        names.add(name)
        grew = true
      }
    }
  }
  return names
}

/** The exported names of an `e2e/lib` module whose declaration reaches the mock pair. */
export function mockHelpers(source: string, file: string): string[] {
  const program = parse(source, file)
  const re = matcher(BASE_TOKENS)
  const found: string[] = []
  for (const statement of program.body as Node[]) {
    if (statement.type !== 'ExportNamedDeclaration' || !isNode(statement.declaration)) continue
    const declaration = statement.declaration
    if (!re.test(source.slice(declaration.start, declaration.end))) continue
    if (declaration.type === 'FunctionDeclaration' && isNode(declaration.id)) found.push(String(declaration.id.name))
    if (declaration.type === 'VariableDeclaration')
      for (const d of declaration.declarations as Node[]) if (isNode(d.id) && d.id.type === 'Identifier') found.push(String(d.id.name))
  }
  return found
}

/**
 * The tests of one spec file that reach the mock pair without a `@serial` tag (on the test or on a `describe` around
 * it), as `<file>: <describe> > <title>`.
 */
export function untaggedMockTests(source: string, file: string, helpers: readonly string[] = []): string[] {
  const program = parse(source, file)
  const re = matcher(mockNames(program, source, helpers))
  const reaches = (n: Node) => re.test(source.slice(n.start, n.end))
  const found: string[] = []

  type Scope = { titles: string[]; mock: boolean; tagged: boolean }
  /** Whether the `test.use` and hook calls directly in a body reach the mock pair. */
  const scopeReaches = (body: Node[]) =>
    body.some((s) => s.type === 'ExpressionStatement' && isNode(s.expression) && s.expression.type === 'CallExpression' && kindOf(s.expression) === 'scope' && reaches(s.expression))

  const visit = (node: Node, scope: Scope) => {
    if (node.type === 'CallExpression') {
      const kind = kindOf(node)
      const args = node.arguments as Node[]
      const title = titleOf(args[0], source)
      if (kind === 'describe') {
        const callback = args[args.length - 1]
        const body = isNode(callback) && isNode(callback.body) && callback.body.type === 'BlockStatement' ? (callback.body.body as Node[]) : []
        const inner: Scope = {
          titles: title === undefined ? scope.titles : [...scope.titles, title],
          mock: scope.mock || scopeReaches(body),
          tagged: scope.tagged || (args.length >= 3 && hasSerialTag(args[1])),
        }
        for (const child of children(node)) visit(child, inner)
        return
      }
      if (kind === 'test' && title !== undefined && args.length >= 2) {
        const tagged = scope.tagged || (args.length >= 3 && hasSerialTag(args[1]))
        if ((scope.mock || reaches(node)) && !tagged) found.push(`${file}: ${[...scope.titles, title].join(' > ')}`)
        return
      }
    }
    for (const child of children(node)) visit(child, scope)
  }

  visit(program, { titles: [], mock: scopeReaches(program.body as Node[]), tagged: false })
  return found
}
