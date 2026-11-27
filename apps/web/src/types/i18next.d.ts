import type { defaultNS, resources } from '@/i18n/i18n'

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: typeof defaultNS
    strictInterpolationChecks: true
    resources: (typeof resources)['en']
  }
}
