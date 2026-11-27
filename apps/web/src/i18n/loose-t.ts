import type { TFunction } from 'i18next'

/** Any `t` the app passes around (the hook's, `i18n.t`, a namespaced one). */
export type AnyT = TFunction<any, any> // oxlint-disable-line typescript/no-explicit-any

type LooseCall = (key: string, options?: Record<string, unknown>) => string

/**
 * The lookups here build keys at run time (a lens and its value, a rule id, a problem code), which
 * the typed `t` cannot check. Each such key is covered by a test over the catalogues instead.
 */
export const loose = (t: AnyT): LooseCall => t as unknown as LooseCall
