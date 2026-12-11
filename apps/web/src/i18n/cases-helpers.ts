import { act, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { expect } from 'vitest'
import { createRoutes } from '@/routers/router'
import { FakeAuthClient } from '@/test/fake-auth-client'
import { DEFAULT_SETTINGS, emptyApi, type StubApi } from '@/test/stub-api'
import { i18n } from './i18n'

/** The breadcrumb landmark is found by its slot, because its own name is translated too. */
export const breadcrumb = () => document.querySelector('[data-slot="breadcrumb"]') as HTMLElement

/** An empty API with extra scripted routes. */
export function apiWith(routes: Record<string, unknown> = {}): StubApi {
  const api = emptyApi()
  for (const [key, value] of Object.entries(routes)) api.on(key, value)
  return api
}

export async function openAccountMenu() {
  await userEvent.click(await screen.findByRole('button', { name: /^(Account menu|เมนูบัญชี)$/ }))
}

export async function pickInMenu(name: 'English' | 'ไทย') {
  await openAccountMenu()
  await userEvent.click(await screen.findByRole('menuitemradio', { name }))
}

/** Renders the auth routes (signed out) or the app with a given auth client at `path`. */
export function renderRoutes(path: string, api: StubApi, fake: FakeAuthClient = FakeAuthClient.signedOut()) {
  const router = createMemoryRouter(createRoutes(fake, { apiClient: api.client() }), { initialEntries: [path] })
  const view = render(createElement(RouterProvider, { router }))
  return { router, fake, ...view }
}

export const settingsOf = (language: string | null) => ({ ...DEFAULT_SETTINGS, language })

export async function toThai() {
  await act(async () => {
    await i18n.changeLanguage('th')
    document.documentElement.lang = 'th'
  })
}

export async function toEnglish() {
  await act(async () => {
    await i18n.changeLanguage('en')
    document.documentElement.lang = 'en'
  })
}

export const THAI = /[฀-๿]/

/** Words that stay Latin in a Thai screen: product, the language option, codes, file formats, sample data. */
export const BASE_ALLOWED: (string | RegExp)[] = [
  'Investhesis', 'English', 'USD', 'THB', 'CSV', 'XLSX', 'JSON', 'SET', 'NASDAQ', 'NYSE', 'GICS', 'AMEX', 'mai',
  // Names of other products or people, and a key name, kept in Latin on purpose by the approved Thai wording.
  'Excel', 'Peter', 'Lynch', 'Moat', 'Enter',
  // Financials: the data source's name and the trailing-twelve-months column head (files and sources keep their English).
  'Yahoo', 'TTM',
  // An email address (the signed-in user's, or the placeholder) is data, not UI text.
  /[\w.+-]+@[\w.-]+/g,
  // A file extension in the drop-zone hint.
  /\.(csv|xlsx)\b/g,
]

export type Leak = { where: string; text: string }

/** Latin words of 3+ letters in text nodes and in aria-label, title, placeholder and alt, outside the allowed ones. */
export function englishLeaks(root: ParentNode = document.body, allowed: readonly (string | RegExp)[] = []): Leak[] {
  const leaks: Leak[] = []
  const strip = (text: string) => {
    let out = text
    const all = [...BASE_ALLOWED, ...allowed]
    // Whole phrases first, then patterns, so a pattern cannot eat part of a longer allowed phrase.
    for (const a of all.filter((x): x is string => typeof x === 'string').sort((x, y) => y.length - x.length)) out = out.split(a).join(' ')
    for (const a of all.filter((x): x is RegExp => x instanceof RegExp)) out = out.replace(a, ' ')
    return out
  }
  const check = (where: string, text: string | null) => {
    if (!text) return
    const rest = strip(text)
    const found = /[A-Za-z]{3,}/.exec(rest)
    if (found) leaks.push({ where, text: text.trim() })
  }
  const walker = document.createTreeWalker(root as Node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = (node as Text).parentElement
      if (parent && !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(parent.tagName)) check(`<${parent.tagName.toLowerCase()}>`, node.textContent)
    } else {
      const el = node as Element
      for (const attr of ['aria-label', 'title', 'placeholder', 'alt']) check(`${el.tagName.toLowerCase()}[${attr}]`, el.getAttribute(attr))
    }
  }
  return leaks
}

export async function expectNoEnglish(screenName: string, allowed: readonly (string | RegExp)[] = []) {
  await waitFor(() => expect(englishLeaks(document.body, allowed).map((l) => `${screenName} ${l.where}: ${l.text}`)).toEqual([]))
}
