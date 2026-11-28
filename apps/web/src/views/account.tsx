import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useCurrentUser } from '@/features/auth/current-user'
import { ChangePasswordForm } from '@/features/auth/components/change-password-form'

export function Component() {
  const { t, i18n } = useTranslation(['auth', 'common'])
  const user = useCurrentUser()
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    document.title = `${t('account.title')} · ${t('common:appName')}`
  }, [t])

  // Focus the heading when the page appears, not when a language switch re-words it.
  const shownIn = useRef(i18n.language)
  useEffect(() => {
    if (shownIn.current === i18n.language) headingRef.current?.focus()
    shownIn.current = i18n.language
  }, [i18n.language])

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h1 ref={headingRef} tabIndex={-1} className="font-heading text-2xl font-semibold outline-none">
          {t('account.title')}
        </h1>
        {user ? <p className="text-sm text-muted-foreground">{t('account.signedInAs', { email: user.email })}</p> : null}
      </div>
      <ChangePasswordForm />
    </section>
  )
}
