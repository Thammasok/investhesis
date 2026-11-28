import { useId, useRef, useState, type FormEvent } from 'react'
import { CircleAlertIcon } from 'lucide-react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { loose } from '@/i18n/loose-t'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { useAuthClient } from '../auth-client-context'
import type { AuthErrorCode } from '../auth-client'
import { authErrorMessage } from '../auth-errors'
import { newPasswordKeys, problemKey, type FieldErrorKeys } from '../field-error'
import { PasswordInput } from './password-input'
import { Spinner } from './spinner'

/** Change password for the signed-in user (FR-013), in a card on the Account page. */
export function ChangePasswordForm() {
  const authClient = useAuthClient()
  const { t } = useTranslation('auth')
  const titleId = useId()
  const [errors, setErrors] = useState<FieldErrorKeys>({})
  const [formError, setFormError] = useState<AuthErrorCode | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const busy = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const currentRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const confirmRef = useRef<HTMLInputElement>(null)

  // Focus after the error state is committed, so the field already reads as invalid.
  const focusLater = (ref: { current: HTMLInputElement | null }) => queueMicrotask(() => ref.current?.focus())

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current) return
    const data = new FormData(event.currentTarget)
    const current = String(data.get('current') ?? '')
    const password = String(data.get('password') ?? '')
    const confirm = String(data.get('confirm') ?? '')

    setFormError(null)
    const invalid = newPasswordKeys(password, confirm)
    setErrors(invalid)
    if (invalid.password || invalid.confirm) {
      focusLater(invalid.password ? passwordRef : confirmRef)
      return
    }

    busy.current = true
    setSubmitting(true)
    const result = await authClient.changePassword(current, password)
    busy.current = false
    // Commit now: the inputs are disabled while submitting and can only be focused once enabled.
    flushSync(() => setSubmitting(false))

    if (result.ok) {
      formRef.current?.reset()
      toast.success(t('changePassword.changed'))
      focusLater(currentRef)
      return
    }
    if (result.error === 'wrong_current_password') {
      setErrors({ current: problemKey(result.error) })
      if (currentRef.current) currentRef.current.value = ''
      focusLater(currentRef)
    } else if (result.error === 'same_password' || result.error === 'weak_password') {
      setErrors({ password: problemKey(result.error) })
      focusLater(passwordRef)
    } else {
      setFormError(result.error)
    }
  }

  return (
    <Card className="max-w-lg">
      <form ref={formRef} aria-labelledby={titleId} onSubmit={handleSubmit}>
        <CardHeader>
          <CardTitle id={titleId}>{t('changePassword.title')}</CardTitle>
          <CardDescription>{t('changePassword.description')}</CardDescription>
        </CardHeader>
        <CardContent className="mt-6">
          <FieldGroup>
            {formError ? (
              <Alert variant="destructive">
                <CircleAlertIcon aria-hidden="true" />
                <AlertDescription className="text-destructive">{authErrorMessage(formError, t)}</AlertDescription>
              </Alert>
            ) : null}
            <Field data-invalid={errors.current ? true : undefined}>
              <FieldLabel htmlFor="current">{t('changePassword.current')}</FieldLabel>
              <PasswordInput
                id="current"
                name="current"
                ref={currentRef}
                autoComplete="current-password"
                required
                disabled={submitting}
                aria-invalid={errors.current ? true : undefined}
                aria-describedby={errors.current ? 'current-error' : undefined}
              />
              {errors.current ? <FieldError id="current-error">{loose(t)(errors.current)}</FieldError> : null}
            </Field>
            <Field data-invalid={errors.password ? true : undefined}>
              <FieldLabel htmlFor="password">{t('newPassword.label')}</FieldLabel>
              <PasswordInput
                id="password"
                name="password"
                ref={passwordRef}
                autoComplete="new-password"
                disabled={submitting}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? 'password-error' : undefined}
              />
              {errors.password ? <FieldError id="password-error">{loose(t)(errors.password)}</FieldError> : null}
            </Field>
            <Field data-invalid={errors.confirm ? true : undefined}>
              <FieldLabel htmlFor="confirm">{t('newPassword.confirmLabel')}</FieldLabel>
              <PasswordInput
                id="confirm"
                name="confirm"
                ref={confirmRef}
                autoComplete="new-password"
                disabled={submitting}
                aria-invalid={errors.confirm ? true : undefined}
                aria-describedby={errors.confirm ? 'confirm-error' : undefined}
              />
              {errors.confirm ? <FieldError id="confirm-error">{loose(t)(errors.confirm)}</FieldError> : null}
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="mt-6 justify-end">
          <Button type="submit" className="w-full sm:w-auto" disabled={submitting} aria-busy={submitting}>
            {submitting ? <Spinner /> : null}
            {submitting ? t('changePassword.saving') : t('changePassword.submit')}
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}
