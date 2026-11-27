import { render, type RenderOptions } from '@testing-library/react'
import type { ReactElement } from 'react'
import { i18n, type Language } from '@/i18n/i18n'

/** Runs `fn` with the app in `lng`; setup.ts puts it back to English after the test. */
export async function withLanguage<T>(lng: Language, fn: () => T | Promise<T>): Promise<T> {
  await i18n.changeLanguage(lng)
  document.documentElement.lang = lng
  return fn()
}

/** Renders `ui` with the app already switched to Thai. */
export async function renderInThai(ui: ReactElement, options?: RenderOptions) {
  return withLanguage('th', () => render(ui, options))
}
