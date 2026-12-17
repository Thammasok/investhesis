import { describe, expect, it } from 'vitest'
import { DEFAULT_WORKERS, FINAL_SPECS, workersFrom } from './projects.ts'

describe('workersFrom', () => {
  it('TC-U-1204: worker count defaults when E2E_WORKERS is unset', () => {
    // Arrange
    const env = {}

    // Act
    const workers = workersFrom(env)

    // Assert
    expect(workers).toBe(4)
    expect(DEFAULT_WORKERS).toBe(4)
  })

  it('TC-U-1204: an empty E2E_WORKERS counts as unset', () => {
    // Arrange
    const env = { E2E_WORKERS: '' }

    // Act
    const workers = workersFrom(env)

    // Assert
    expect(workers).toBe(DEFAULT_WORKERS)
  })

  it.each(['1', '6', '10'])('TC-U-1205: worker count reads the positive integer %s', (value) => {
    // Arrange
    const env = { E2E_WORKERS: value }

    // Act
    const workers = workersFrom(env)

    // Assert
    expect(workers).toBe(Number(value))
  })

  it.each(['0', '-1', 'abc', '2.5', '4x', ' 6 ', '06', '1e1'])('TC-U-1206: the invalid worker count %j is refused, naming the variable and the value', (value) => {
    // Arrange
    const env = { E2E_WORKERS: value }

    // Act
    const read = () => workersFrom(env)

    // Assert
    expect(read).toThrow(/E2E_WORKERS/)
    expect(read).toThrow(JSON.stringify(value))
  })
})

describe('FINAL_SPECS', () => {
  it('TC-U-1207: the final files are listed once: the whole-log scan and the wall-clock specs', () => {
    // Arrange
    const expected = ['zz-api-logs.spec.ts', 'vc-perf.spec.ts', 'vcm-perf.spec.ts', 'vcg-perf.spec.ts', 'i18n-perf.spec.ts', 'sl-perf.spec.ts', 'sr-perf.spec.ts', 'pf-perf.spec.ts', 'ut-perf.spec.ts', 'dt-perf.spec.ts', 'ce-perf.spec.ts', 'fin-perf.spec.ts', 'nt-perf.spec.ts', 'ai-perf.spec.ts', 'tl-perf.spec.ts', 'cash-perf.spec.ts', 'ov-perf.spec.ts']

    // Act
    const listed = [...FINAL_SPECS]

    // Assert
    expect(listed).toEqual(expected)
    expect(new Set(listed).size).toBe(listed.length)
  })
})
