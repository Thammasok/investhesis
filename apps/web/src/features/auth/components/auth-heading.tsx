import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * The centred h1 and lead of every auth page. It sets `document.title` and takes focus on mount,
 * so a screen reader announces the new page after a client-side navigation.
 */
export function AuthHeading({
  title,
  docTitle = title,
  children,
}: {
  title: string
  /** The tab title when it differs from the heading. */
  docTitle?: string
  children?: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const ref = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    document.title = `${docTitle} · ${t('appName')}`
  }, [docTitle, t])

  // Focus when the page appears, not when a language switch re-words the heading.
  const shownIn = useRef(i18n.language)
  useEffect(() => {
    if (shownIn.current === i18n.language) ref.current?.focus()
    shownIn.current = i18n.language
  }, [docTitle, i18n.language])

  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <h1 ref={ref} tabIndex={-1} className="text-2xl font-bold outline-none">
        {title}
      </h1>
      {children ? <p className="text-sm text-balance text-muted-foreground">{children}</p> : null}
    </div>
  )
}
