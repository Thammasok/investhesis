import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from '@/app'
import { readConfig } from '@/config'
import { createAuthClient } from '@/features/auth/create-auth-client'
import { initI18n } from '@/i18n/i18n'
import { detectLanguage, readStoredLanguage } from '@/i18n/language'
import { initTheme } from '@/theme/theme'
import '@/index.css'
import '@/thai-font.css'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')

// Same result as the inline script in index.html; starts the System and other-tab listeners.
initTheme()

// Both catalogues are bundled, so the first paint is already in the detected language.
const language = detectLanguage({ stored: readStoredLanguage(), languages: navigator.languages })
await initI18n(language)
document.documentElement.lang = language

// Throws a clear error at startup when supabase mode lacks its URL or key.
const authClient = createAuthClient(readConfig(import.meta.env))

createRoot(root).render(
  <StrictMode>
    <App authClient={authClient} />
  </StrictMode>,
)
