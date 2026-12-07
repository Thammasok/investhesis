import { LanguagesIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@/components/ui/dropdown-menu'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { LANGUAGES, isLanguage } from '@/i18n/i18n'
import { useLanguage } from '@/i18n/use-language'

/** Each option is named in its own language and script, whatever language is on screen (ux-design.md). */
const OPTION_NAMES = { en: 'English', th: 'ไทย' } as const

/** The auth pages' toggle: single choice, never emptied (pressing the pressed item does nothing). */
export function LanguageSwitch() {
  const { t } = useTranslation('common')
  const { language, setLanguage } = useLanguage()
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      aria-label={t('language.label')}
      value={language}
      onValueChange={(value) => {
        if (isLanguage(value)) setLanguage(value)
      }}
    >
      {LANGUAGES.map((lng) => (
        <ToggleGroupItem key={lng} value={lng} lang={lng} className="px-3">
          {OPTION_NAMES[lng]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

/** Short visible names of the button group; the accessible names stay the full ones in `OPTION_NAMES`. */
const SHORT_NAMES = { en: 'EN', th: 'TH' } as const

/**
 * The account menu's Language row: the label and a two-button group (EN | TH), the current one filled. The
 * buttons are radio menu items, so arrow keys still reach them (plain buttons are skipped by the menu).
 */
export function LanguageMenuItems() {
  const { t } = useTranslation('common')
  const { language, setLanguage } = useLanguage()
  return (
    <div className="flex items-center justify-between gap-3 px-1.5 py-1">
      <span className="flex items-center gap-2 text-sm">
        <LanguagesIcon aria-hidden="true" className="size-4 text-muted-foreground" />
        <span id="language-menu-label">{t('language.label')}</span>
      </span>
      <DropdownMenuRadioGroup
        aria-labelledby="language-menu-label"
        value={language}
        onValueChange={(value) => {
          if (isLanguage(value)) setLanguage(value)
        }}
        className="flex divide-x overflow-hidden rounded-md border"
      >
        {LANGUAGES.map((lng) => (
          <DropdownMenuRadioItem
            key={lng}
            value={lng}
            lang={lng}
            aria-label={OPTION_NAMES[lng]}
            className="min-w-10 justify-center rounded-none px-2.5 pr-2.5 text-xs font-medium data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=checked]:focus:bg-primary data-[state=checked]:focus:text-primary-foreground [&>span:first-child]:hidden"
          >
            {SHORT_NAMES[lng]}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </div>
  )
}
