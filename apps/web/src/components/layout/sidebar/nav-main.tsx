import { useTranslation } from "react-i18next"
import { Link, useLocation, useSearchParams } from "react-router"
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { navItems } from "./nav-items"

const FAVORITES_TO = '/stocks?favorite=yes'

/** Favorites is active on /stocks with `favorite=yes` as its only favorite value; Stocks is then not (ADR-005). */
function isActive(pathname: string, favorite: string[], to: string) {
  const onFavorites = pathname === '/stocks' && favorite.length === 1 && favorite[0] === 'yes'
  if (to === FAVORITES_TO) return onFavorites
  if (to === '/stocks' && onFavorites) return false
  const path = to.split('?')[0] as string
  return pathname === path || pathname.startsWith(`${path}/`)
}

export function NavMain() {
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const favorite = params.getAll('favorite')
  const { t } = useTranslation()
  const { isMobile, setOpenMobile } = useSidebar()

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{t('sidebar.portfolio')}</SidebarGroupLabel>
      <SidebarMenu>
        {navItems.map(({ to, label, icon: Icon }) => {
          const active = isActive(pathname, favorite, to)
          return (
          <SidebarMenuItem key={to}>
            <SidebarMenuButton asChild isActive={active} tooltip={t(`nav.${label}`)}>
              {/* On a phone the sidebar is a sheet; close it once a page is picked. A Link, not a NavLink: NavLink ignores the query string. */}
              <Link to={to} aria-current={active ? 'page' : undefined} onClick={() => isMobile && setOpenMobile(false)}>
                <Icon />
                <span>{t(`nav.${label}`)}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          )
        })}
      </SidebarMenu>
    </SidebarGroup>
  )
}
