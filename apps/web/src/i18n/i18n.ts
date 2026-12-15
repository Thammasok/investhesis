import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import enAi from '@/i18n/locales/en/ai'
import enAuth from '@/i18n/locales/en/auth'
import enChains from '@/i18n/locales/en/chains'
import enCash from '@/i18n/locales/en/cash'
import enCommon from '@/i18n/locales/en/common'
import enConcentration from '@/i18n/locales/en/concentration'
import enExports from '@/i18n/locales/en/exports'
import enFilters from '@/i18n/locales/en/filters'
import enImports from '@/i18n/locales/en/imports'
import enLenses from '@/i18n/locales/en/lenses'
import enLists from '@/i18n/locales/en/lists'
import enProblems from '@/i18n/locales/en/problems'
import enPortfolios from '@/i18n/locales/en/portfolios'
import enRelations from '@/i18n/locales/en/relations'
import enShares from '@/i18n/locales/en/shares'
import enStocks from '@/i18n/locales/en/stocks'
import enCeo from '@/i18n/locales/en/ceo'
import enFinancials from '@/i18n/locales/en/financials'
import enNotes from '@/i18n/locales/en/notes'
import enTheses from '@/i18n/locales/en/theses'
import enValidation from '@/i18n/locales/en/validation'
import thAi from '@/i18n/locales/th/ai'
import thAuth from '@/i18n/locales/th/auth'
import thChains from '@/i18n/locales/th/chains'
import thCash from '@/i18n/locales/th/cash'
import thCommon from '@/i18n/locales/th/common'
import thConcentration from '@/i18n/locales/th/concentration'
import thExports from '@/i18n/locales/th/exports'
import thFilters from '@/i18n/locales/th/filters'
import thImports from '@/i18n/locales/th/imports'
import thLenses from '@/i18n/locales/th/lenses'
import thLists from '@/i18n/locales/th/lists'
import thProblems from '@/i18n/locales/th/problems'
import thPortfolios from '@/i18n/locales/th/portfolios'
import thRelations from '@/i18n/locales/th/relations'
import thShares from '@/i18n/locales/th/shares'
import thStocks from '@/i18n/locales/th/stocks'
import thCeo from '@/i18n/locales/th/ceo'
import thFinancials from '@/i18n/locales/th/financials'
import thNotes from '@/i18n/locales/th/notes'
import thTheses from '@/i18n/locales/th/theses'
import thValidation from '@/i18n/locales/th/validation'

export const LANGUAGES = ['en', 'th'] as const
export type Language = (typeof LANGUAGES)[number]

/** English is the default and the fallback for any missing key (FR-003). */
export const DEFAULT_LANGUAGE: Language = 'en'

export const defaultNS = 'common'

// Both languages ship in the entry chunk, so first paint is already in the right language and
// no catalogue request is made (NFR-001).
export const resources = {
  en: {
    common: enCommon,
    ai: enAi,
    auth: enAuth,
    stocks: enStocks,
    lists: enLists,
    imports: enImports,
    exports: enExports,
    filters: enFilters,
    concentration: enConcentration,
    chains: enChains,
    theses: enTheses,
    notes: enNotes,
    ceo: enCeo,
    financials: enFinancials,
    relations: enRelations,
    portfolios: enPortfolios,
    cash: enCash,
    shares: enShares,
    lenses: enLenses,
    validation: enValidation,
    problems: enProblems,
  },
  th: {
    common: thCommon,
    ai: thAi,
    auth: thAuth,
    stocks: thStocks,
    lists: thLists,
    imports: thImports,
    exports: thExports,
    filters: thFilters,
    concentration: thConcentration,
    chains: thChains,
    theses: thTheses,
    notes: thNotes,
    ceo: thCeo,
    financials: thFinancials,
    relations: thRelations,
    portfolios: thPortfolios,
    cash: thCash,
    shares: thShares,
    lenses: thLenses,
    validation: thValidation,
    problems: thProblems,
  },
} as const

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value)
}

export function initI18n(lng: Language) {
  return i18n.use(initReactI18next).init({
    lng,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: LANGUAGES,
    ns: Object.keys(resources.en),
    defaultNS,
    resources,
    interpolation: { escapeValue: false }, // React already escapes
    initAsync: false,
  })
}

export { i18n }
