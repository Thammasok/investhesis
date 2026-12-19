import { ChevronsUpDownIcon, LogOutIcon, SettingsIcon, UserIcon } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Link, useNavigate } from "react-router"
import { LanguageMenuItems } from "@/components/language-switch"
import { ThemeMenuItems } from "@/components/theme-switch"
import { useAuthClient } from "@/features/auth/auth-client-context"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"

import type { SidebarUser } from "./sidebar-user"

/** First two letters of the email's local part, upper-cased. */
function initials(name: string) {
  const letters = name.split("@")[0].replace(/[^\p{L}\p{N}]/gu, "")
  return letters.slice(0, 2).toUpperCase() || "?"
}

function UserSummary({ user }: { user: SidebarUser }) {
  return (
    <>
      <Avatar className="size-8 rounded-full">
        <AvatarFallback className="rounded-full">{initials(user.name)}</AvatarFallback>
      </Avatar>
      <div className="grid flex-1 text-left text-sm leading-normal">
        <span className="truncate font-medium">{user.name}</span>
        {user.email !== user.name ? <span className="truncate text-xs">{user.email}</span> : null}
      </div>
    </>
  )
}

/**
 * Account menu at the foot of the sidebar. Sign out ends the session, then replaces the history
 * entry with the sign-in page, so Back can't return to the app.
 */
export function NavUser({ user }: { user: SidebarUser }) {
  const { isMobile } = useSidebar()
  const authClient = useAuthClient()
  const navigate = useNavigate()
  const { t } = useTranslation('common')

  async function signOut() {
    await authClient.signOut()
    void navigate("/auth/sign-in", { replace: true })
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              aria-label={t('accountMenu')}
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <UserSummary user={user} />
              <ChevronsUpDownIcon className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-64 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <UserSummary user={user} />
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <LanguageMenuItems />
            <ThemeMenuItems />
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem asChild>
                <Link to="/settings/account">
                  <UserIcon />
                  {t('account')}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/settings/preferences">
                  <SettingsIcon />
                  {t('settings')}
                </Link>
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void signOut()}>
              <LogOutIcon />
              {t('signOut')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
