import { Loader2Icon, UploadIcon } from 'lucide-react'
import { useState, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

type DropZoneProps = {
  loading: boolean
  onFile: (file: File) => void
}

/** A label around a visually hidden file input: the keyboard and the picker work without drag and drop. */
export function DropZone({ loading, onFile }: DropZoneProps) {
  const { t } = useTranslation('imports')
  const [dragging, setDragging] = useState(false)

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    // Two files: the first is used. A drop without files (text) does nothing.
    const file = event.dataTransfer.files[0]
    if (file && !loading) onFile(file)
  }

  return (
    <label
      onDragOver={(event) => {
        event.preventDefault()
        if (!loading) setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        'flex flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center hover:bg-muted/50 focus-within:ring-[3px] focus-within:ring-ring/50',
        dragging && 'border-primary bg-muted/50',
        loading && 'opacity-60',
      )}
    >
      <input
        type="file"
        accept=".csv,.xlsx"
        aria-label={t('drop.chooseFile')}
        aria-describedby="import-limits"
        disabled={loading}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0]
          // Reset so choosing the same file again fires another change.
          event.target.value = ''
          if (file) onFile(file)
        }}
      />
      {loading ? (
        <p className="flex items-center gap-2 font-medium">
          <Loader2Icon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {t('busy.checking')}
        </p>
      ) : (
        <p className="flex flex-wrap items-center justify-center gap-x-2">
          <UploadIcon className="size-4" aria-hidden="true" />
          <span>{t('drop.prompt')}</span>
          <span className="rounded-md border px-2 py-0.5 text-sm font-medium">{t('drop.chooseFile')}</span>
        </p>
      )}
      <p id="import-limits" className="text-sm text-muted-foreground">
        {t('drop.limits')}
      </p>
    </label>
  )
}
