import { execFileSync } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const api = new URL('../../../', import.meta.url).pathname

/** Runs oxlint on one file and returns its output and exit status. */
function lint(file: string): { out: string; status: number } {
  try {
    return { out: execFileSync('pnpm', ['exec', 'oxlint', file], { cwd: api, encoding: 'utf8', stdio: 'pipe' }), status: 0 }
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; status?: number }
    return { out: `${err.stdout ?? ''}${err.stderr ?? ''}`, status: err.status ?? 1 }
  }
}

describe('holdings write fence', () => {
  it('lint fails when a module outside transactions and stocks imports a holdings writer or the table', () => {
    const file = `${api}src/modules/lists/zz-fence-fixture.ts`
    try {
      writeFileSync(
        file,
        "import { syncPositions } from '../transactions/holdings-writes.ts'\nimport { holdings } from '../../db/schema/index.ts'\nexport const x = [syncPositions, holdings]\n",
      )
      const { out, status } = lint(file)
      expect(status).not.toBe(0)
      expect(out).toContain('no-restricted-imports')
    } finally {
      rmSync(file, { force: true })
    }
  })

  it('the same imports pass inside modules/stocks', () => {
    const file = `${api}src/modules/stocks/zz-fence-fixture.ts`
    try {
      writeFileSync(file, "import { upsertHeldUnknown } from './holdings-writes.ts'\nexport const x = upsertHeldUnknown\n")
      expect(lint(file).status).toBe(0)
    } finally {
      rmSync(file, { force: true })
    }
  })
})
