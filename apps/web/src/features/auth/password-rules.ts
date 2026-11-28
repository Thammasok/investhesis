import { i18n } from '@/i18n/i18n'

export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 72

/** The catalogue rule a new password fails (`auth:password.<rule>`). */
export type PasswordRule = 'required' | 'tooShort' | 'tooLong' | 'mismatch'
export type PasswordRuleErrors = { password?: PasswordRule; confirm?: PasswordRule }
export type PasswordErrors = { password?: string; confirm?: string }

/**
 * The one rule set for every new-password field (reset and change; NFR-002). Checks run in
 * order and report the first failure per field; a mismatch is reported on the confirm field only
 * when the password itself is acceptable. Returns rule ids, so a form can keep the failure and
 * word it in whichever language is on screen.
 */
export function checkNewPassword(password: string, confirm: string): PasswordRuleErrors {
  if (password === '') return { password: 'required' }
  if (password.length < PASSWORD_MIN) return { password: 'tooShort' }
  if (password.length > PASSWORD_MAX) return { password: 'tooLong' }
  if (confirm !== password) return { confirm: 'mismatch' }
  return {}
}

/** The same check with the messages in the current language. */
export function validateNewPassword(password: string, confirm: string): PasswordErrors {
  const found = checkNewPassword(password, confirm)
  return {
    ...(found.password ? { password: i18n.t(`auth:password.${found.password}`) } : {}),
    ...(found.confirm ? { confirm: i18n.t(`auth:password.${found.confirm}`) } : {}),
  }
}
