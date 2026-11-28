import type { AuthErrorCode } from './auth-client'
import { checkNewPassword, type PasswordRule } from './password-rules'

/** A field's failure as a catalogue key, so the text follows the language while the error is on screen. */
export type FieldErrorKey = `auth:password.${PasswordRule}` | `problems:${AuthErrorCode}`
export type FieldErrorKeys = { current?: FieldErrorKey; password?: FieldErrorKey; confirm?: FieldErrorKey }

export const problemKey = (code: AuthErrorCode): FieldErrorKey => `problems:${code}`

/** `checkNewPassword` with each failed rule as a key. */
export function newPasswordKeys(password: string, confirm: string): FieldErrorKeys {
  const found = checkNewPassword(password, confirm)
  return {
    ...(found.password ? { password: `auth:password.${found.password}` as const } : {}),
    ...(found.confirm ? { confirm: `auth:password.${found.confirm}` as const } : {}),
  }
}
