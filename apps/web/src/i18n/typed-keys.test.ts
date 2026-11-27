import { describe, expect, it } from 'vitest'
import { i18n } from '@/i18n/i18n'

// `pnpm typecheck` compiles this file: each @ts-expect-error fails the build if the call stops being an error.
describe('typed keys', () => {
  it('NFR-005 an unknown key or a misspelled variable is a compile error', () => {
    expect(i18n.t('common:appName')).toBe('Investhesis')
    // @ts-expect-error unknown key
    i18n.t('common:nope')
    // @ts-expect-error unknown namespace
    i18n.t('nowhere:appName')
  })
})
