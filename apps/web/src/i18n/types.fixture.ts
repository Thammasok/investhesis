import { i18n } from '@/i18n/i18n'

// TC-C-1039: compiled by `pnpm typecheck` (tsc -b). Each @ts-expect-error fails the build when the call
// below it stops being a type error, so the typed keys cannot silently loosen.
export const validCall: string = i18n.t('stocks:count', { count: 2 })

// @ts-expect-error an unknown key in a known namespace
export const unknownKey = i18n.t('stocks:doesNotExist')

// Finding F-I18N-2: the design wants a missing `count` to be a type error, but i18next's types accept it.
// static-cases.test.ts pins this with it.fails; when i18next (or a wrapper) rejects it, restore the
// expect-error directive above the call.
export const missingCount = i18n.t('stocks:count', {})

// @ts-expect-error a key that is not in the common namespace
export const unknownCommon = i18n.t('common:nope')
