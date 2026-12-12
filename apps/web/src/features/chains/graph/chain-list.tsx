import type { Chain } from '@investhesis/domain'
import { ChevronRightIcon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { cn } from '@/lib/utils'
import { chainGraphSearch, countsText } from '../chains-model'

type Props = {
  chains: readonly Chain[]
  selectedId: string
  params: URLSearchParams
}

/** The chains in view, in the Lanes order, one link each; a pick writes `chain` with `replace` (FR-102, FR-103). */
export function ChainList({ chains, selectedId, params }: Props) {
  const { t } = useTranslation('chains')
  const current = useRef<HTMLAnchorElement | null>(null)
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' })
  }, [selectedId])
  const firstId = chains[0]?.id ?? null
  return (
    <nav aria-label={t('list.label')} className="md:sticky md:top-4 md:max-h-[calc(min(70vh,720px)+10rem)] md:self-start md:overflow-y-auto md:pr-1">
      <ul className="space-y-1">
        {chains.map((chain) => {
          const isCurrent = chain.id === selectedId
          const search = chainGraphSearch(params, { chain: chain.id }, firstId)
          return (
            <li key={chain.id}>
              <Link
                ref={isCurrent ? current : undefined}
                replace
                to={{ search: search ? `?${search}` : '' }}
                aria-current={isCurrent ? 'true' : undefined}
                className={cn(
                  'group flex items-start gap-2 rounded-md border-l-2 border-transparent px-3 py-2 outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring',
                  isCurrent && 'border-foreground bg-accent text-accent-foreground',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium break-words">{chain.title}</span>
                  <span className={cn('block text-xs tabular-nums', isCurrent ? 'text-accent-foreground' : 'text-muted-foreground group-hover:text-accent-foreground')}>
                    {chain.count === 0 ? t('section.noStocksYet') : countsText({ count: chain.count, held: chain.held, value: '0.00', valued: false })}
                  </span>
                </span>
                {isCurrent ? <ChevronRightIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
