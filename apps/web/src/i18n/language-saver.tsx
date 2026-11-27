import type { ReactNode } from 'react'
import { LanguageSaverContext, type LanguageSaver } from './language-saver-context'

export function LanguageSaverProvider({ value, children }: { value: LanguageSaver | null; children: ReactNode }) {
  return <LanguageSaverContext.Provider value={value}>{children}</LanguageSaverContext.Provider>
}
