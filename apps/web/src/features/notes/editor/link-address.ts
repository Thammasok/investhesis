import { isAllowedHref } from '@investhesis/domain'

/**
 * What the link popover saves for what was typed: an address with a scheme must be http, https or mailto;
 * a bare email becomes `mailto:`, anything else gets `https://`. `null` when it cannot be a link (FR-003).
 */
export function normaliseLinkAddress(raw: string): string | null {
  const text = raw.trim()
  if (text === '' || /\s/.test(text)) return null
  let href: string
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(text)) href = text
  else if (/^[^\s@/]+@[^\s@/]+$/.test(text)) href = `mailto:${text}`
  else href = `https://${text}`
  if (!isAllowedHref(href)) return null
  try {
    new URL(href)
  } catch {
    return null
  }
  return href
}
