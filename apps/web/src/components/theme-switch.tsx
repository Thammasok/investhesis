import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { isTheme, THEMES, type Theme } from '@/theme/theme'
import { useTheme } from '@/theme/use-theme'

const ICONS = { light: SunIcon, dark: MoonIcon, system: MonitorIcon } as const

/** The account menu's Theme row: label, the current name (muted) and three radio items with icons. The menu stays open on a pick, so the schemes can be compared. */
export function ThemeMenuItems() {
  const { t } = useTranslation('common')
  const { theme, setTheme } = useTheme()
  return (
    <div className="flex items-center justify-between gap-3 px-1.5 py-1">
      <span className="text-sm">
        <span id="theme-menu-label">{t('theme.label')}</span>
        <span aria-hidden className="ml-1.5 text-xs text-muted-foreground">
          {t(`theme.${theme}`)}
        </span>
      </span>
      <DropdownMenuRadioGroup
        aria-labelledby="theme-menu-label"
        value={theme}
        onValueChange={(value) => {
          if (isTheme(value)) setTheme(value)
        }}
        className="flex divide-x overflow-hidden rounded-md border"
      >
        {THEMES.map((value) => {
          const Icon = ICONS[value]
          return (
            <DropdownMenuRadioItem
              key={value}
              value={value}
              aria-label={t(`theme.${value}`)}
              onSelect={(event) => event.preventDefault()}
              className="min-w-10 justify-center rounded-none px-2.5 pr-2.5 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=checked]:focus:bg-primary data-[state=checked]:focus:text-primary-foreground [&>span:first-child]:hidden"
            >
              <Icon className="size-4" />
            </DropdownMenuRadioItem>
          )
        })}
      </DropdownMenuRadioGroup>
    </div>
  )
}

/** The auth pages' switch: one icon button of the current choice that opens a small radio menu (stored on the device only). */
export function ThemeSwitch() {
  const { t } = useTranslation('common')
  const { theme, setTheme } = useTheme()
  const Icon = ICONS[theme]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon-sm" aria-label={t('theme.button', { name: t(`theme.${theme}`) })}>
          <Icon className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-36">
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => {
            if (isTheme(value)) setTheme(value as Theme)
          }}
        >
          {THEMES.map((value) => {
            const ItemIcon = ICONS[value]
            return (
              <DropdownMenuRadioItem key={value} value={value}>
                <ItemIcon className="size-4" />
                {t(`theme.${value}`)}
              </DropdownMenuRadioItem>
            )
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
