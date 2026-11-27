import { useTranslation } from 'react-i18next'
import { DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@/components/ui/dropdown-menu'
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

/** The account menu's Language group: a label and two radio items, the current one checked. */
export function LanguageMenuItems() {
  const { t } = useTranslation('common')
  const { language, setLanguage } = useLanguage()
  return (
    <>
      <DropdownMenuLabel id="language-menu-label" className="text-xs text-muted-foreground">
        {t('language.label')}
      </DropdownMenuLabel>
      <DropdownMenuRadioGroup
        aria-labelledby="language-menu-label"
        value={language}
        onValueChange={(value) => {
          if (isLanguage(value)) setLanguage(value)
        }}
      >
        {LANGUAGES.map((lng) => (
          <DropdownMenuRadioItem key={lng} value={lng} lang={lng}>
            {OPTION_NAMES[lng]}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  )
}
