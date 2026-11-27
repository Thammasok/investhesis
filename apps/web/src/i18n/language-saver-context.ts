import { createContext, useContext } from 'react'
import type { ApiClient } from '@/lib/api-client'

/** Who the language choice is saved for. Absent outside the signed-in area (auth pages save nothing). */
export type LanguageSaver = { api: ApiClient; userId: string }

export const LanguageSaverContext = createContext<LanguageSaver | null>(null)

export function useLanguageSaver(): LanguageSaver | null {
  return useContext(LanguageSaverContext)
}
