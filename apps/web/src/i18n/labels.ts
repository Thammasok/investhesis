import { LENS_LABELS, type ThesisType } from '@investhesis/domain'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { loose, type AnyT } from '@/i18n/loose-t'

export type HoldingState = 'held' | 'notHeld' | 'heldUnknown'
export type LensName = keyof typeof LENS_LABELS

export type LensLabels = {
  lensName: (lens: LensName) => string
  /** The label of a stored lens value; a value the catalogue does not know is shown as stored (FR-005). */
  lensValue: (lens: string, value: string) => string
  notSet: string
  /** A chain lens value: a chain id, or `<id>:<position>`; names come from the stocks in view. */
  chainValue: (lens: 'valueChain' | 'valueChainPosition', value: string, names: ReadonlyMap<string, string>) => string
  thesisType: (type: ThesisType) => string
  holdingState: (state: HoldingState) => string
}

/** Non-hook form for route actions and loaders (`i18n.t`) and for tests. */
export function lensLabels(t: AnyT): LensLabels {
  const call = loose(t)
  return {
    lensName: (lens) => call(`lenses:names.${lens}`, { defaultValue: LENS_LABELS[lens] }),
    lensValue: (lens, value) =>
      // Keys are the canonical spellings (checked free of "." and ":"); anything else falls back.
      /[.:]/.test(value) ? value : call(`lenses:values.${lens}.${value}`, { defaultValue: value }),
    notSet: call('lenses:notSet'),
    chainValue: (lens, value, names) => {
      const unknown = call('lenses:unknownChain')
      if (lens === 'valueChain') return names.get(value) ?? unknown
      const at = value.lastIndexOf(':')
      const id = at < 0 ? value : value.slice(0, at)
      const position = at < 0 ? '' : value.slice(at + 1)
      return call('lenses:chainPosition', {
        chain: names.get(id) ?? unknown,
        position: position === '' ? call('lenses:noPosition') : call(`lenses:values.valueChainPosition.${position}`, { defaultValue: position }),
      })
    },
    thesisType: (type) => call(`lenses:thesisTypes.${type}`),
    holdingState: (state) => call(`lenses:holding.${state}`),
  }
}

/** Re-computed on a language switch, because `t` changes with the language. */
export function useLensLabels(): LensLabels {
  const { t } = useTranslation()
  return useMemo(() => lensLabels(t), [t])
}
