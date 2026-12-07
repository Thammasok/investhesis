import type { ReactNode } from 'react'
import { AccountSaverContext, type AccountSaver } from './account-saver-context'

export function AccountSaverProvider({ value, children }: { value: AccountSaver | null; children: ReactNode }) {
  return <AccountSaverContext.Provider value={value}>{children}</AccountSaverContext.Provider>
}
