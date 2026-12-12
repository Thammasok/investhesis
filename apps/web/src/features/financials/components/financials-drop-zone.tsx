import { UploadIcon } from 'lucide-react'
import { useState, type DragEvent, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

type Props = {
  inputRef: Ref<HTMLInputElement>
  onPick: (picked: File[]) => void
}

/** The stock import's drop zone for several files: a label around a visually hidden input, so the keyboard and the picker work without drag and drop. */
export function FinancialsDropZone({ inputRef, onPick }: Props) {
  const { t } = useTranslation('financials')
  const [dragging, setDragging] = useState(false)

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    // A drop without files (text) does nothing.
    const dropped = [...event.dataTransfer.files]
    if (dropped.length > 0) onPick(dropped)
  }

  return (
    <label
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        'flex flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center hover:bg-muted/50 focus-within:ring-[3px] focus-within:ring-ring/50',
        dragging && 'border-primary bg-muted/50',
      )}
    >
      <input
        ref={inputRef}
        id="fin-import-files"
        type="file"
        multiple
        accept=".json,.csv,application/json,text/csv"
        aria-label={t('import.files.label')}
        aria-describedby="fin-import-hint"
        className="sr-only"
        onChange={(event) => {
          const picked = [...(event.target.files ?? [])]
          // Reset so choosing the same file again fires another change.
          event.target.value = ''
          if (picked.length > 0) onPick(picked)
        }}
      />
      <p className="flex flex-wrap items-center justify-center gap-x-2">
        <UploadIcon className="size-4" aria-hidden="true" />
        <span>{t('import.files.drop')}</span>
        <span className="rounded-md border px-2 py-0.5 text-sm font-medium">{t('import.files.choose')}</span>
      </p>
      <p id="fin-import-hint" className="text-sm text-muted-foreground">
        {t('import.files.hint')}
      </p>
    </label>
  )
}
