import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * A `key` for a Radix Select that changes with the language. Radix builds the texts of its hidden native
 * `<option>`s once, so a switch must rebuild the Select to re-word them. The remount would drop focus, so when
 * the trigger had it, it is given back to the new trigger after the switch.
 */
export function useLanguageKey(trigger: React.RefObject<HTMLElement | null>): string {
  const { i18n } = useTranslation()
  const language = i18n.language
  const seen = useRef(language)
  const hadFocus = useRef(false)
  if (seen.current !== language) {
    // The DOM is still the old one here, so the focused element is the old trigger.
    hadFocus.current = trigger.current !== null && document.activeElement === trigger.current
    seen.current = language
  }
  useLayoutEffect(() => {
    if (hadFocus.current) trigger.current?.focus()
    hadFocus.current = false
  }, [language, trigger])
  return language
}
