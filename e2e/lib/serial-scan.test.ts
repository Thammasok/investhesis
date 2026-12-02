import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mockHelpers, untaggedMockTests } from './serial-scan.ts'

const E2E = join(import.meta.dirname, '..')
const LIB = join(E2E, 'lib')

describe('untaggedMockTests', () => {
  it('TC-A-1202: the scan flags a test that reaches the mock API and has no @serial tag', () => {
    // Arrange
    const source = `import { test } from '@playwright/test'
import { MOCK_API_ORIGIN } from './lib/sl.ts'
test('TC-E-1: reads the mock user', async () => { await fetch(MOCK_API_ORIGIN + '/me') })
test('TC-E-2: signed in', async () => {})`

    // Act
    const found = untaggedMockTests(source, 'x.spec.ts')

    // Assert
    expect(found).toEqual(['x.spec.ts: TC-E-1: reads the mock user'])
  })

  it('TC-A-1202: the scan follows a local constant and a describe-level test.use to the mock web', () => {
    // Arrange
    const source = `import { test } from '@playwright/test'
const MOCK_WEB = \`http://localhost:\${process.env.E2E_MOCK_WEB_PORT ?? '5273'}\`
test.describe('mock mode', () => {
  const MOCK = MOCK_WEB
  test.use({ baseURL: MOCK })
  test('TC-E-3: lands', async ({ page }) => { await page.goto('/stocks') })
})
test('TC-E-4: elsewhere', async ({ page }) => { await page.goto('/stocks') })`

    // Act
    const found = untaggedMockTests(source, 'y.spec.ts')

    // Assert
    expect(found).toEqual(['y.spec.ts: mock mode > TC-E-3: lands'])
  })

  it('TC-A-1202: a @serial tag on the test or on an enclosing describe satisfies the scan', () => {
    // Arrange
    const source = `import { test } from '@playwright/test'
const MOCK_WEB = 'http://localhost:5273'
test.describe('mock mode', { tag: ['@serial'] }, () => {
  test.use({ baseURL: MOCK_WEB })
  test('TC-E-5: lands', async () => {})
})
test('TC-E-6: smoke', { tag: '@serial' }, async ({ page }) => { await page.goto(\`\${MOCK_WEB}/stocks\`) })`

    // Act
    const found = untaggedMockTests(source, 'z.spec.ts')

    // Assert
    expect(found).toEqual([])
  })

  it('TC-A-1202: the scan flags a test that calls a lib helper reaching the mock pair', () => {
    // Arrange
    const source = `import { test } from '@playwright/test'
import { mockSettings } from './lib/m.ts'
test.fail('TC-E-7: pinned', async () => { await mockSettings() })`

    // Act
    const found = untaggedMockTests(source, 'w.spec.ts', ['mockSettings'])

    // Assert
    expect(found).toEqual(['w.spec.ts: TC-E-7: pinned'])
  })
})

describe('the E2E specs', () => {
  it('TC-A-1202: every test in e2e/*.spec.ts that reaches the mock-mode servers is tagged @serial', () => {
    // Arrange
    const helpers = readdirSync(LIB)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .flatMap((f) => mockHelpers(readFileSync(join(LIB, f), 'utf8'), f))
    const specs = readdirSync(E2E).filter((f) => f.endsWith('.spec.ts'))

    // Act
    const untagged = specs.flatMap((f) => untaggedMockTests(readFileSync(join(E2E, f), 'utf8'), f, helpers))

    // Assert
    expect(specs.length).toBeGreaterThan(40)
    expect(untagged).toEqual([])
  })
})
