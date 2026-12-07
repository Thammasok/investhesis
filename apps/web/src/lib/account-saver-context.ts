import { createContext, useContext } from 'react'
import type { ApiClient } from '@/lib/api-client'

/** Who the account preferences (language, theme) are saved for. Absent outside the signed-in area (auth pages save nothing). */
export type AccountSaver = { api: ApiClient; userId: string }

export const AccountSaverContext = createContext<AccountSaver | null>(null)

export function useAccountSaver(): AccountSaver | null {
  return useContext(AccountSaverContext)
}
