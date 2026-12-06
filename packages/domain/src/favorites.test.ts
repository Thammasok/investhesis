import { describe, expect, it } from 'vitest'
import { FavoriteInput } from './favorites.ts'

describe('FavoriteInput', () => {
  it('TC-U-1700: accepts a boolean', () => {
    expect(FavoriteInput.parse({ favorite: true })).toEqual({ favorite: true })
    expect(FavoriteInput.parse({ favorite: false })).toEqual({ favorite: false })
  })

  it('TC-U-1701: refuses anything else, naming the path', () => {
    const bodies = [{}, { favorite: 'true' }, { favorite: 1 }, { favorite: null }, { favorite: true, extra: 1 }]
    const paths = bodies.map((b) => {
      const issues = FavoriteInput.safeParse(b).error?.issues ?? []
      expect(issues).toHaveLength(1)
      return issues[0]?.path[0] ?? (issues[0]?.code === 'unrecognized_keys' ? (issues[0] as { keys: string[] }).keys[0] : undefined)
    })
    expect(paths).toEqual(['favorite', 'favorite', 'favorite', 'favorite', 'extra'])
  })
})
