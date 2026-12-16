import { describe, expect, it } from 'vitest'
import { changedTestFiles, chooseRef, DEFAULT_REPEAT, expandSpecs, importsOf, repeatCount, resolveSpecs, specsImporting } from './quick-map.ts'

describe('resolveSpecs', () => {
  it('TC-U-1213: a feature folder maps to its specs', () => {
    // Arrange
    const map = { 'apps/web/src/features/chains/': ['vc-*'] }

    // Act
    const result = resolveSpecs(['apps/web/src/features/chains/chain-section.tsx'], map)

    // Assert
    expect(result).toEqual({ specs: ['vc-*'], unmapped: [] })
  })

  it('TC-U-1214: the longest matching prefix wins and specs are not repeated', () => {
    // Arrange
    const map = { 'apps/web/src/features/': [], 'apps/web/src/features/theses/': ['tl-*'] }

    // Act
    const result = resolveSpecs(['apps/web/src/features/theses/a.tsx', 'apps/web/src/features/theses/b.tsx'], map)

    // Assert
    expect(result).toEqual({ specs: ['tl-*'], unmapped: [] })
  })

  it('TC-U-1214: an entry with no specs counts as mapped', () => {
    // Arrange
    const map = { 'apps/web/src/features/': [], 'apps/web/src/features/theses/': ['tl-*'] }

    // Act
    const result = resolveSpecs(['apps/web/src/features/new-thing/a.tsx'], map)

    // Assert
    expect(result).toEqual({ specs: [], unmapped: [] })
  })

  it.each([
    'apps/web/src/components/layout/app-layout.tsx',
    'apps/api/src/plugins/security.ts',
    'packages/domain/src/chains.ts',
  ])('TC-U-1215: app code with no entry is reported as unmapped (%s)', (path) => {
    // Arrange
    const map = {}

    // Act
    const result = resolveSpecs([path], map)

    // Assert
    expect(result).toEqual({ specs: [], unmapped: [path] })
  })

  it('TC-U-1216: docs and test-only files are neither specs nor unmapped', () => {
    // Arrange
    const map = { 'apps/web/src/features/chains/': ['vc-*'] }
    const changed = [
      'docs/todo.md',
      'apps/web/src/features/chains/x.test.tsx',
      'apps/web/src/test/stub-api.ts',
      'apps/api/test/db.ts',
      'packages/domain/src/chains.test.ts',
      'e2e/lib/projects.test.ts',
    ]

    // Act
    const result = resolveSpecs(changed, map)

    // Assert
    expect(result).toEqual({ specs: [], unmapped: [] })
  })

  it('TC-U-1217: a changed spec runs itself', () => {
    // Arrange
    const map = { 'apps/web/src/features/chains/': ['vc-*'] }

    // Act
    const result = resolveSpecs(['e2e/sl-import.spec.ts'], map)

    // Assert
    expect(result).toEqual({ specs: ['sl-import.spec.ts'], unmapped: [] })
  })
})

describe('expandSpecs', () => {
  const files = ['vc-chains.spec.ts', 'vc-perf.spec.ts', 'vcg-draw.spec.ts', 'sl-import.spec.ts']

  it('TC-A-1222 (pure part): a glob matches whole file names, so vc-* does not take vcg-*', () => {
    // Act
    const result = expandSpecs(['vc-*', 'sl-import.spec.ts', 'vc-chains*'], files)

    // Assert
    expect(result).toEqual(['sl-import.spec.ts', 'vc-chains.spec.ts', 'vc-perf.spec.ts'])
  })

  it('TC-A-1222 (pure part): a glob that matches no file gives nothing', () => {
    // Act
    const result = expandSpecs(['zz-*'], files)

    // Assert
    expect(result).toEqual([])
  })
})

describe('specsImporting', () => {
  it('TC-A-1222 (pure part): a changed helper runs the specs that import it, also through another helper', () => {
    // Arrange
    const imports = {
      'e2e/tl-entries.spec.ts': ['e2e/lib/tl.ts', 'e2e/lib/sl.ts'],
      'e2e/vc-chains.spec.ts': ['e2e/lib/vc.ts'],
      'e2e/sl-a11y.spec.ts': ['e2e/lib/states.ts'],
      'e2e/lib/states.ts': ['e2e/lib/vc.ts'],
      'e2e/lib/vc.ts': ['e2e/lib/sl.ts'],
    }

    // Act
    const fromVc = specsImporting(['e2e/lib/vc.ts'], imports)
    const fromSl = specsImporting(['e2e/lib/sl.ts'], imports)

    // Assert
    expect(fromVc).toEqual(['sl-a11y.spec.ts', 'vc-chains.spec.ts'])
    expect(fromSl).toEqual(['sl-a11y.spec.ts', 'tl-entries.spec.ts', 'vc-chains.spec.ts'])
  })

  it('TC-A-1222 (pure part): import specifiers resolve against the importing file', () => {
    // Arrange
    const source = [
      "import { expect } from '@playwright/test'",
      "import { a } from './lib/tl.ts'",
      "import type { B } from './lib/sl.ts'",
      "import { C } from '../packages/domain/src/index.ts'",
      "export { d } from './kit.ts'",
      "const m = await import('./lib/vcg.ts')",
    ].join('\n')

    // Act
    const result = importsOf('e2e/x.spec.ts', source)

    // Assert
    expect(result).toEqual(['e2e/lib/tl.ts', 'e2e/lib/sl.ts', 'packages/domain/src/index.ts', 'e2e/kit.ts', 'e2e/lib/vcg.ts'])
  })
})

describe('race finder (AI-R6)', () => {
  it('TC-U-2953: the repeat count is 3 by default and follows TEST_QUICK_REPEAT when it is a positive integer', () => {
    // Arrange
    const values = [undefined, '', '1', ' 5 ', '0', '-2', '2.5', 'abc']

    // Act
    const counts = values.map(repeatCount)

    // Assert
    expect(DEFAULT_REPEAT).toBe(3)
    expect(counts).toEqual([3, 3, 1, 5, 3, 3, 3, 3])
  })

  it('TC-U-2954: only the changed test files of the package are repeated, as paths inside it', () => {
    // Arrange
    const changed = ['apps/web/src/a.test.tsx', 'apps/web/src/a.tsx', 'apps/api/src/b.test.ts', 'docs/x.md', 'apps/web/src/c.timing.test.ts']

    // Act
    const web = changedTestFiles(changed, 'apps/web/')
    const domain = changedTestFiles(changed, 'packages/domain/')

    // Assert
    expect(web).toEqual(['src/a.test.tsx', 'src/c.timing.test.ts'])
    expect(domain).toEqual([])
  })
})

describe('chooseRef', () => {
  it('TC-U-1231: with no ref on a clean main the last commit is compared, so a committed task selects its specs', () => {
    expect(chooseRef(undefined, 'abc', 'abc')).toEqual({ ref: 'HEAD~1', note: expect.stringContaining('last commit') })
  })

  it.each([
    ['an explicit ref is used as given, even on main', 'v0.24.0', 'abc', 'abc', 'v0.24.0'],
    ['off main the default stays main', undefined, 'abc', 'def', 'main'],
    ['a missing main or HEAD sha keeps main (the ref check then reports it)', undefined, null, 'def', 'main'],
  ])('TC-U-1232: %s', (_name, arg, mainSha, headSha, ref) => {
    expect(chooseRef(arg, mainSha, headSha)).toEqual({ ref, note: null })
  })
})
