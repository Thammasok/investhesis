import { TriangleAlertIcon } from 'lucide-react'
import { Component, lazy, Suspense, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { loadNoteEditor } from './load-editor'
import type { NoteEditorProps } from './note-editor'

let LazyEditor = lazy(loadNoteEditor)
/** A failed `lazy` keeps its rejection for good, so Try again swaps in a fresh one that calls `import()` again. */
const reloadEditor = () => {
  LazyEditor = lazy(loadNoteEditor)
}

/** Reads the current `LazyEditor` when it mounts, so the remount after Try again picks up the fresh one. */
function Editor(props: NoteEditorProps) {
  const Current = LazyEditor
  return <Current {...props} />
}

class EditorBoundary extends Component<{ fallback: (reset: () => void) => ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  reset = () => this.setState({ failed: false })
  render() {
    return this.state.failed ? this.props.fallback(this.reset) : this.props.children
  }
}

/** The editor as the forms use it: a skeleton while the chunk loads, an alert with Try again when it cannot. */
export function NoteEditorField(props: NoteEditorProps) {
  const { t } = useTranslation('notes')
  return (
    <EditorBoundary
      fallback={(reset) => (
        <Alert role="alert">
          <TriangleAlertIcon aria-hidden="true" className="text-destructive" />
          <div className="flex flex-wrap items-center gap-3">
            <span>{t('editor.loadFailed')}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                reloadEditor()
                reset()
              }}
            >
              {t('editor.tryAgain')}
            </Button>
          </div>
        </Alert>
      )}
    >
      <Suspense fallback={<Skeleton role="status" aria-label={t('editor.loading')} className="h-72 w-full rounded-md" />}>
        <Editor {...props} />
      </Suspense>
    </EditorBoundary>
  )
}
