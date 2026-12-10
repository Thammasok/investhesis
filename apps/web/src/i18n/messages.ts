import { MESSAGES } from '@investhesis/domain'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { loose, type AnyT } from '@/i18n/loose-t'
import { DEFAULT_LANGUAGE, i18n, resources } from '@/i18n/i18n'
import { ApiError } from '@/lib/api-client'

export type Rule = { rule: string; params: Record<string, string | number> }

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Static messages: the domain's own text is the key of the lookup (ADR-005). Where two keys share
// one text, the first stays (exchangeForMarket and indexForMarket read the same).
const STATIC = new Map<string, string>()
for (const [rule, value] of Object.entries(MESSAGES)) {
  if (typeof value === 'string' && !STATIC.has(value)) STATIC.set(value, rule)
}

// Function messages: call the domain function with sentinel arguments, then turn the text around
// the sentinels into a pattern that captures them.
const S1 = '\u0001one\u0001'
const S2 = '\u0001two\u0001'
const pattern = (text: string, groups: Record<string, string>) => {
  let source = escape(text)
  for (const [sentinel, group] of Object.entries(groups)) source = source.replace(escape(sentinel), group)
  return new RegExp(`^${source}$`, 's')
}

const FUNCTION_RULES: { rule: string; regex: RegExp; read: (m: RegExpExecArray) => Rule['params'] }[] = [
  {
    rule: 'oneOf',
    regex: pattern(MESSAGES.oneOf([S1]), { [S1]: '(?<values>.*)' }),
    read: (m) => ({ values: m.groups?.values ?? '' }),
  },
  {
    rule: 'exchangeForMarket',
    regex: pattern(MESSAGES.exchangeForMarket(S2, [S1]), { [S1]: '(?<allowed>.*?)', [S2]: '(?<market>.*)' }),
    read: (m) => ({ market: m.groups?.market ?? '', allowed: m.groups?.allowed ?? '' }),
  },
  {
    rule: 'ceoYearRange',
    regex: pattern(MESSAGES.ceoYearRange(22), { '22': '(?<max>\\d+)' }),
    read: (m) => ({ max: Number(m.groups?.max ?? 0) }),
  },
  {
    rule: 'chainExists',
    // The count is a number, so use 22 (plural) and match both "stock" and "stocks".
    regex: pattern(MESSAGES.chainExists(S1, 22), { [S1]: '(?<name>.*)', '22 stocks': '(?<count>\\d+) stocks?' }),
    read: (m) => ({ name: m.groups?.name ?? '', count: Number(m.groups?.count ?? 0) }),
  },
  {
    rule: 'chainUnknownPosition',
    regex: pattern(MESSAGES.chainUnknownPosition(S1), { [S1]: '(?<text>.*)' }),
    read: (m) => ({ text: m.groups?.text ?? '' }),
  },
  {
    rule: 'chainPositionConflict',
    regex: pattern(MESSAGES.chainPositionConflict(S1), { [S1]: '(?<name>.*)' }),
    read: (m) => ({ name: m.groups?.name ?? '' }),
  },
]

/** The rule a domain validation message belongs to, with its parameters; `undefined` for unknown text. */
export function ruleOf(message: string): Rule | undefined {
  const rule = STATIC.get(message)
  if (rule) return { rule, params: {} }
  for (const candidate of FUNCTION_RULES) {
    const match = candidate.regex.exec(message)
    if (match) return { rule: candidate.rule, params: candidate.read(match) }
  }
  return undefined
}

/** A domain message in the current language; unknown text is the generic one, never English in Thai. */
export function validationText(message: string, t: AnyT): string {
  const found = ruleOf(message)
  return found ? loose(t)(`validation:${found.rule}`, found.params) : loose(t)('validation:invalid')
}

/**
 * A rule message that came from the API or from a check the web did not make itself. A known rule is
 * worded in the language on screen; text no rule matches stays as the API wrote it in English and
 * is replaced by the generic text in any other language, so a screen never mixes in English.
 */
export function serverMessageText(message: string, t: AnyT): string {
  if (ruleOf(message) || i18n.language !== DEFAULT_LANGUAGE) return validationText(message, t)
  return message
}

export function useValidationText(): (message: string) => string {
  const { t } = useTranslation()
  return useCallback((message) => validationText(message, t), [t])
}

const PROBLEMS = resources.en.problems as Record<string, string>
const IMPORT_MAX_ROWS = '1,000'

/**
 * The text for a failed API call, never the API's English `detail` (FR-009). Order: the call
 * site's override for the code (a catalogue key), the code's own entry, the status, the generic one.
 */
export function problemText(error: unknown, t: AnyT, overrides: Record<string, string> = {}): string {
  const call = loose(t)
  if (!(error instanceof ApiError)) return call('problems:generic')
  const params = {
    max: IMPORT_MAX_ROWS,
    columns: error.errors.map((e) => e.path).join(', '),
  }
  const override = Object.hasOwn(overrides, error.code) ? overrides[error.code] : undefined
  if (override) return call(override, params)
  if (error.code !== 'generic' && Object.hasOwn(PROBLEMS, error.code)) return call(`problems:${error.code}`, params)
  if (error.status === 413) return call('problems:file_too_large')
  if (error.status === 415) return call('problems:file_unsupported')
  return call('problems:generic')
}

export function useProblemText(): (error: unknown, overrides?: Record<string, string>) => string {
  const { t } = useTranslation()
  return useCallback((error, overrides) => problemText(error, t, overrides), [t])
}
