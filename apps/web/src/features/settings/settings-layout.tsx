import { useTranslation } from 'react-i18next'
import { NavLink, Outlet } from 'react-router'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { settingsNavItems } from './settings-nav-items'

/**
 * The Settings area: a menu on the left (a row above the page below `md`) and the picked page beside it.
 * Hand-composed from shadcn parts (ghost `buttonVariants` on router links), the pattern of shadcn's own
 * settings example: `Tabs` would not change the address and `Sidebar` is already the app's main navigation.
 */
export function SettingsLayout() {
  const { t } = useTranslation('common')
  return (
    <div className="flex flex-col gap-6 md:flex-row md:gap-10">
      <nav aria-label={t('settingsNav.label')} className="md:w-48 md:shrink-0">
        <ul className="-mx-1 flex gap-1 overflow-x-auto px-1 md:mx-0 md:flex-col md:overflow-visible md:px-0">
          {settingsNavItems.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                className={({ isActive }) =>
                  cn(
                    buttonVariants({ variant: 'ghost' }),
                    'w-full justify-start',
                    isActive ? 'bg-muted font-semibold hover:bg-muted' : 'text-muted-foreground hover:text-foreground',
                  )
                }
              >
                <Icon aria-hidden="true" />
                {t(`settingsNav.${label}`)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  )
}
