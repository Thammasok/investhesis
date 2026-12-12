import {
  ArrowDownUpIcon,
  BriefcaseIcon,
  ChartPieIcon,
  LineChartIcon,
  ListIcon,
  NotebookTextIcon,
  NetworkIcon,
  StarIcon,
  type LucideIcon,
} from "lucide-react"

export type NavItem = { to: string; label: 'stocks' | 'favorites' | 'concentration' | 'chains' | 'lists' | 'notes' | 'portfolios' | 'importExport'; icon: LucideIcon }

/** The signed-in area's pages, in sidebar order; `label` is a key of `common:nav`. */
export const navItems: NavItem[] = [
  { to: "/stocks", label: 'stocks', icon: LineChartIcon },
  { to: "/stocks?favorite=yes", label: 'favorites', icon: StarIcon },
  { to: "/portfolios", label: 'portfolios', icon: BriefcaseIcon },
  { to: "/concentration", label: 'concentration', icon: ChartPieIcon },
  { to: "/chains", label: 'chains', icon: NetworkIcon },
  { to: "/lists", label: 'lists', icon: ListIcon },
  { to: "/notes", label: 'notes', icon: NotebookTextIcon },
  { to: "/import-export", label: 'importExport', icon: ArrowDownUpIcon },
]
