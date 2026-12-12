import type { NoteSummary } from '@investhesis/domain'
import { PinIcon } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { isEdited, noteDay, rowDate } from '../format'

type Props = {
  items: readonly NoteSummary[]
  open: string | undefined
  /** `?q=&stock=` to keep on every link. */
  search: string
  onPick: (id: string) => void
}

/** The list of `/notes`: a nav of Links (NavLink would drop the query). The open note has `aria-current="page"`. */
export function NoteList({ items, open, search, onPick }: Props) {
  const { t } = useTranslation('notes')
  // The open item stays in view when the detail changes or the list is re-read.
  useEffect(() => {
    if (open) document.querySelector<HTMLElement>(`[data-note-row="${CSS.escape(open)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, items])

  return (
    <nav aria-label={t('page.list')}>
      <ul className="divide-y">
        {items.map((note) => {
          const current = note.id === open
          const sub = current ? 'text-accent-foreground' : 'text-muted-foreground group-hover:text-accent-foreground'
          const date = isEdited(note) ? rowDate(note) : noteDay(note.createdAt)
          return (
            <li key={note.id}>
              <Link
                to={{ pathname: `/notes/${note.id}`, search }}
                data-note-row={note.id}
                aria-current={current ? 'page' : undefined}
                onClick={() => onPick(note.id)}
                className={`group block border-s-2 px-3 py-2.5 hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${current ? 'border-primary bg-accent text-accent-foreground' : 'border-transparent'}`}
              >
                <span className="flex items-center gap-1.5">
                  {note.pinned ? (
                    <>
                      <PinIcon className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="sr-only">{t('page.pinnedMark')}: </span>
                    </>
                  ) : null}
                  <span className="truncate text-sm font-medium">{note.title}</span>
                </span>
                <span className={`block truncate text-xs ${sub}`}>
                  {note.stock.ticker} · {note.stock.name}
                </span>
                <span className={`line-clamp-2 text-xs ${sub}`}>
                  <time dateTime={isEdited(note) ? note.updatedAt : note.createdAt}>{date}</time>
                  {note.excerpt ? ` · ${note.excerpt}` : ''}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
