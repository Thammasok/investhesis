import { useTranslation } from "react-i18next"
import { NavLink, useLocation } from "react-router"
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { navItems } from "./nav-items"

function isActivePath(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`)
}

export function NavMain() {
  const { pathname } = useLocation()
  const { t } = useTranslation()
  const { isMobile, setOpenMobile } = useSidebar()

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{t('sidebar.portfolio')}</SidebarGroupLabel>
      <SidebarMenu>
        {navItems.map(({ to, label, icon: Icon }) => (
          <SidebarMenuItem key={to}>
            <SidebarMenuButton asChild isActive={isActivePath(pathname, to)} tooltip={t(`nav.${label}`)}>
              {/* On a phone the sidebar is a sheet; close it once a page is picked. */}
              <NavLink to={to} onClick={() => isMobile && setOpenMobile(false)}>
                <Icon />
                <span>{t(`nav.${label}`)}</span>
              </NavLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  )
}
