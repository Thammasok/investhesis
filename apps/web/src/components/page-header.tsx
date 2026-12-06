import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

type PageHeaderProps = {
  /** Plain text: the tab title (`<title> · Investhesis`) and, unless `heading` is given, the h1. */
  title: string
  heading?: ReactNode
  /** A control before the title, such as the star on the stock page; Shift+Tab from the h1 reaches it. */
  leading?: ReactNode
  description?: ReactNode
  /** Buttons on the right; below `sm` they wrap under the title. */
  actions?: ReactNode
}

/**
 * Page header of ux-design.md §Shared patterns. Sets the tab title and focuses the h1 so a route
 * change is announced to screen readers.
 */
export function PageHeader({ title, heading, leading, description, actions }: PageHeaderProps) {
  const { t, i18n } = useTranslation()
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    document.title = `${title} · ${t('appName')}`
  }, [title, t])

  // The heading takes focus when the page appears, not when a language switch re-words the title.
  const shownIn = useRef(i18n.language)
  useEffect(() => {
    if (shownIn.current === i18n.language) headingRef.current?.focus()
    shownIn.current = i18n.language
  }, [title, i18n.language])

  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="space-y-1">
        {leading ? (
          <div className="flex items-center gap-2">
            {leading}
            <h1 ref={headingRef} tabIndex={-1} className="font-heading text-2xl font-semibold outline-none">
              {heading ?? title}
            </h1>
          </div>
        ) : (
          <h1 ref={headingRef} tabIndex={-1} className="font-heading text-2xl font-semibold outline-none">
            {heading ?? title}
          </h1>
        )}
        {description ? <div className="text-sm text-muted-foreground">{description}</div> : null}
      </div>
      {actions ? <div className="flex w-full flex-wrap gap-2 sm:w-auto">{actions}</div> : null}
    </header>
  )
}
