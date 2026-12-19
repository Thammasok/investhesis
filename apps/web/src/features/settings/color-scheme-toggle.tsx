import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { isTheme, THEMES } from '@/theme/theme'
import { useTheme } from '@/theme/use-theme'

const ICONS = { light: SunIcon, dark: MoonIcon, system: MonitorIcon } as const

/**
 * The Preferences page's theme switch: three labelled toggle buttons, single choice, never emptied. Kept out of
 * `components/theme-switch.tsx` on purpose: sharing that module with this lazy page splits it into its own
 * `theme-switch-*.js` chunk, which TC-C-1867 forbids (one theme file only).
 */
export function ColorSchemeToggle() {
  const { t } = useTranslation('common')
  const { theme, setTheme } = useTheme()
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      aria-label={t('theme.label')}
      value={theme}
      onValueChange={(value) => {
        if (isTheme(value)) setTheme(value)
      }}
    >
      {THEMES.map((value) => {
        const Icon = ICONS[value]
        return (
          <ToggleGroupItem key={value} value={value} className="px-3">
            <Icon aria-hidden="true" className="size-4" />
            {t(`theme.${value}`)}
          </ToggleGroupItem>
        )
      })}
    </ToggleGroup>
  )
}
