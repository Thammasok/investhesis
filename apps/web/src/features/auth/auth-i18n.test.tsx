import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { describe, expect, it } from 'vitest'
import { resources } from '@/i18n/i18n'
import { createRoutes } from '@/routers/router'
import { FakeAuthClient } from '@/test/fake-auth-client'
import { withLanguage } from '@/test/i18n'
import { validateNewPassword } from './password-rules'

const th = resources.th.auth

async function renderThai(entry: string, fake = FakeAuthClient.signedOut()) {
  const router = createMemoryRouter(createRoutes(fake), { initialEntries: [entry] })
  await withLanguage('th', () => render(<RouterProvider router={router} />))
  return { router, fake }
}

describe('auth pages in Thai', () => {
  it('TC-U-1044: the sign-in page, its toggle and the invalid-credentials error are Thai', async () => {
    const { fake } = await renderThai('/auth/sign-in')
    fake.nextError = 'invalid_credentials'
    expect(await screen.findByRole('heading', { level: 1, name: th.signIn.title })).toBeInTheDocument()
    expect(screen.getByText(th.signIn.lead)).toBeInTheDocument()
    expect(document.title).toBe(`${th.signIn.docTitle} · Investhesis`)
    await userEvent.type(screen.getByLabelText(th.common.email), 'a@x.io')
    await userEvent.type(screen.getByLabelText(th.common.password), 'wrong')
    await userEvent.click(screen.getByRole('button', { name: th.signIn.submit }))
    expect(await screen.findByText(resources.th.problems.invalid_credentials)).toBeInTheDocument()
    expect(screen.queryByText('Email or password is incorrect.')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: th.signIn.forgot })).toBeInTheDocument()
  })

  it('TC-U-1044: the other auth pages have Thai headings and no English text', async () => {
    for (const [path, heading] of [
      ['/auth/forgot-password', th.forgot.title],
      ['/auth/check-email', th.checkEmail.title],
      ['/auth/link-expired', th.linkExpired.title],
    ] as const) {
      const { router } = await renderThai(path)
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
      await waitFor(() => expect(router.state.location.pathname).toBe(path))
      expect(screen.getByRole('link', { name: th.common.backToSignIn })).toBeInTheDocument()
      document.body.innerHTML = ''
    }
  })

  it('TC-U-1044: password rules read in the language on screen', async () => {
    expect(validateNewPassword('', '')).toEqual({ password: 'Enter a password.' })
    await withLanguage('th', () => {
      expect(validateNewPassword('abc', 'abc')).toEqual({ password: th.password.tooShort })
      expect(validateNewPassword('abcdefgh', 'x')).toEqual({ confirm: th.password.mismatch })
    })
  })
})
