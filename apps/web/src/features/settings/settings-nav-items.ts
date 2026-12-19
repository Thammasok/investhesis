import { BotIcon, SlidersHorizontalIcon, UserIcon, type LucideIcon } from 'lucide-react'

export type SettingsNavItem = { to: string; label: 'account' | 'preferences' | 'ai'; icon: LucideIcon }

/** The Settings area's pages, in menu order; `label` is a key of `common:settingsNav`. */
export const settingsNavItems: SettingsNavItem[] = [
  { to: '/settings/account', label: 'account', icon: UserIcon },
  { to: '/settings/preferences', label: 'preferences', icon: SlidersHorizontalIcon },
  { to: '/settings/ai', label: 'ai', icon: BotIcon },
]
