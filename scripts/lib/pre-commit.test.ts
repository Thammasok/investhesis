import { describe, expect, it } from 'vitest'
import { needsCodeCheck } from './pre-commit.ts'

describe('needsCodeCheck', () => {
  it('TC-U-2950: a commit of docs, Claude notes or Markdown only skips the check', () => {
    // Arrange
    const staged = ['docs/features/ai-providers/v1.0/dev-plan.md', '.claude/rules/test-gate.md', 'CLAUDE.md', 'supabase/README.md']

    // Act
    const needed = needsCodeCheck(staged)

    // Assert
    expect(needed).toBe(false)
  })

  it('TC-U-2951: one code, config or script path among docs runs the check', () => {
    // Arrange
    const cases = [
      ['docs/overview/retrospectives.md', 'apps/web/src/main.tsx'],
      ['package.json'],
      ['scripts/git-hooks/pre-commit'],
      ['supabase/migrations/20261214000000_x.sql'],
    ]

    // Act
    const results = cases.map(needsCodeCheck)

    // Assert
    expect(results).toEqual([true, true, true, true])
  })

  it('TC-U-2952: nothing staged needs no check', () => {
    // Arrange
    const staged = ['', '  ']

    // Act
    const needed = needsCodeCheck(staged)

    // Assert
    expect(needed).toBe(false)
  })
})
