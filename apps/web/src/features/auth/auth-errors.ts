import { resources } from '@/i18n/i18n'
import { loose, type AnyT } from '@/i18n/loose-t'
import type { AuthErrorCode } from './auth-client'

/** Every code an auth call can fail with, in the order of `AuthErrorCode`. */
export const AUTH_ERROR_CODES = [
  'invalid_credentials',
  'email_not_confirmed',
  'weak_password',
  'same_password',
  'wrong_current_password',
  'link_invalid',
  'rate_limited',
  'unavailable',
  'unknown',
] as const satisfies readonly AuthErrorCode[]

/** The English copy per code, read from the `problems` catalogue (design.md, Error mapping). */
export const authErrorMessages = Object.fromEntries(
  AUTH_ERROR_CODES.map((code) => [code, resources.en.problems[code]]),
) as Record<AuthErrorCode, string>

/** User-facing copy of an auth failure in the language of `t`. */
export function authErrorMessage(code: AuthErrorCode, t: AnyT): string {
  return loose(t)(`problems:${code}`)
}
