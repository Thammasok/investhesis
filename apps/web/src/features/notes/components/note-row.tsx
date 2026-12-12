import type { NoteSummary } from '@investhesis/domain'
import { PinIcon } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { isEdited, rowDate } from '../format'

type Props = { note: NoteSummary; onOpen: (note: NoteSummary) => void }

/** One note of the stock page: a button that opens the sheet. Its name is the title, "pinned" and the date; the excerpt describes it. */
export function NoteRow({ note, onOpen }: Props) {
  const { t } = useTranslation('notes')
  const excerptId = useId()
  const date = rowDate(note)
  return (
    <button
      type="button"
      data-note-row={note.id}
      aria-label={t(note.pinned ? 'row.namePinned' : 'row.name', { title: note.title, date })}
      aria-describedby={note.excerpt ? excerptId : undefined}
      onClick={() => onOpen(note)}
      className="group flex w-full gap-3 rounded-md px-2 py-2.5 text-start hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <span className="flex w-4 shrink-0 justify-center pt-0.5" aria-hidden="true">
        {note.pinned ? <PinIcon className="size-4 text-foreground group-hover:text-accent-foreground" /> : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
          <span className="truncate text-sm font-medium">{note.title}</span>
          <time dateTime={isEdited(note) ? note.updatedAt : note.createdAt} className="text-xs whitespace-nowrap text-muted-foreground tabular-nums group-hover:text-accent-foreground">
            {date}
          </time>
        </span>
        {note.excerpt ? (
          <span id={excerptId} className="line-clamp-2 text-sm text-muted-foreground group-hover:text-accent-foreground">
            {note.excerpt}
          </span>
        ) : null}
      </span>
    </button>
  )
}
