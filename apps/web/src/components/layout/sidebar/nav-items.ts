import {
  ArrowDownUpIcon,
  ChartPieIcon,
  LineChartIcon,
  ListIcon,
  NetworkIcon,
  type LucideIcon,
} from "lucide-react"

export type NavItem = { to: string; label: 'stocks' | 'concentration' | 'chains' | 'lists' | 'importExport'; icon: LucideIcon }

/** The signed-in area's pages, in sidebar order; `label` is a key of `common:nav`. */
export const navItems: NavItem[] = [
  { to: "/stocks", label: 'stocks', icon: LineChartIcon },
  { to: "/concentration", label: 'concentration', icon: ChartPieIcon },
  { to: "/chains", label: 'chains', icon: NetworkIcon },
  { to: "/lists", label: 'lists', icon: ListIcon },
  { to: "/import-export", label: 'importExport', icon: ArrowDownUpIcon },
]
