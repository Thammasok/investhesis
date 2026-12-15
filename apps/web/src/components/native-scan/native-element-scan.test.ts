import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NATIVE_ALLOWLIST } from '@/components/native-scan/native-allowlist'
import { NATIVE_TO_SHADCN, scanNativeElements, unexplained, type AllowedNative } from '@/components/native-scan/native-element-scan'

const SRC = join(import.meta.dirname, '../..')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sources(path)
    return /\.tsx$/.test(name) ? [path] : []
  })
}

const rel = (path: string) => relative(SRC, path).split(sep).join('/')
// components/ui/ is where the native elements belong; tests and their helpers render what they like.
const SKIP = [/\.test\.tsx$/, /^components\/ui\//, /^test\//, /cases-helpers\.tsx$/]

const scanTree = () =>
  sources(SRC)
    .filter((path) => !SKIP.some((pattern) => pattern.test(rel(path))))
    .flatMap((path) => scanNativeElements(readFileSync(path, 'utf8'), rel(path)))

describe('native element scan (web-ui.md, PROC-R13)', () => {
  it('TC-U-1231 reports each native element that shadcn/ui covers, with its line and the component to use', () => {
    // Arrange
    const source = `import { Button } from '@/components/ui/button'
export const A = () => (
  <form>
    <button type="button">x</button>
    <Button>ok</Button>
    <input />
    <select><option>a</option></select>
    <textarea />
    <label>l</label>
    <table><tbody /></table>
    <dialog />
    <div><span>fine</span></div>
  </form>
)
`

    // Act
    const found = scanNativeElements(source, 'a.tsx')

    // Assert
    expect(found.map((f) => [f.line, f.tag, f.use])).toEqual([
      [4, 'button', 'Button'],
      [6, 'input', 'Input'],
      [7, 'select', 'Select'],
      [8, 'textarea', 'Textarea'],
      [9, 'label', 'Label'],
      [10, 'table', 'Table'],
      [11, 'dialog', 'Dialog'],
    ])
  })

  it('TC-U-1232 every component the scan points to is installed in components/ui/', () => {
    // Act
    const missing = Object.values(NATIVE_TO_SHADCN).filter((c) => !statSync(join(SRC, 'components/ui', `${c.file}.tsx`), { throwIfNoEntry: false }))

    // Assert
    expect(missing).toEqual([])
  })

  it('TC-U-1233 an allowlist entry covers its file, tag and count only: one more use in the file is reported', () => {
    // Arrange
    const one = [{ file: 'a.tsx', line: 3, tag: 'input', use: 'Input' }]
    const two = [...one, { file: 'a.tsx', line: 9, tag: 'input', use: 'Input' }]
    const allow: AllowedNative[] = [{ file: 'a.tsx', tag: 'input', count: 1, reason: 'the hidden file input of a drop zone' }]

    // Act
    const results = [unexplained(one, allow), unexplained(two, allow), unexplained(one, [{ ...allow[0]!, file: 'b.tsx' }])]

    // Assert
    expect(results.map((r) => r.length)).toEqual([0, 2, 1])
  })

  it('TC-U-1234 the app source has no native element that shadcn/ui covers, outside the allowlist', () => {
    // Act
    const findings = unexplained(scanTree(), NATIVE_ALLOWLIST)

    // Assert
    expect(findings.map((f) => `${f.file}:${f.line} <${f.tag}>: use ${f.use} from @/components/ui (or add an allowlist entry with the reason)`)).toEqual([])
  })

  it('TC-U-1235 every allowlist entry has a reason and still matches the source exactly', () => {
    // Arrange
    const found = scanTree()

    // Act
    const stale = NATIVE_ALLOWLIST.filter((a) => found.filter((f) => f.file === a.file && f.tag === a.tag).length !== a.count)
    const unreasoned = NATIVE_ALLOWLIST.filter((a) => a.reason.trim().length <= 10)

    // Assert
    expect(stale.map((a) => `${a.file} <${a.tag}> x${a.count} no longer matches: update or remove the entry`)).toEqual([])
    expect(unreasoned).toEqual([])
  })

  it('TC-U-1236 adding a <button> to a component makes the tree scan fail', () => {
    // Arrange
    const path = join(SRC, 'components/page-header.tsx')
    const source = readFileSync(path, 'utf8')
    const broken = source.replace('{heading ?? title}', '{heading ?? title}<button type="button" />')

    // Act
    const findings = unexplained(scanNativeElements(broken, rel(path)), NATIVE_ALLOWLIST)

    // Assert
    expect(broken).not.toBe(source)
    expect(findings.map((f) => f.tag)).toEqual(['button'])
  })
})
