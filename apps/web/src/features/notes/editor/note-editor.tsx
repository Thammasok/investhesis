import type { NoteDocType } from '@investhesis/domain'
import { EditorContent, useEditor, type Editor, type JSONContent } from '@tiptap/react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { EditorToolbar } from './editor-toolbar'
import { noteExtensions } from './note-extensions'
import './note-editor.css'

export type NoteEditorProps = {
  value: NoteDocType
  onChange: (doc: NoteDocType) => void
  /** Id of the "Note" label. */
  labelledBy: string
  /** Id of the problem text under the editor, when there is one. */
  describedBy?: string | undefined
  invalid?: boolean | undefined
}

/**
 * The rich-text editor (FR-002): the one importer of `@tiptap/*`, loaded as its own chunk through `loadNoteEditor`.
 * The doc it hands to `onChange` is exactly what the schema allows, so what is shown is what `NoteDoc` accepts.
 */
export default function NoteEditor({ value, onChange, labelledBy, describedBy, invalid = false }: NoteEditorProps) {
  const { t, i18n } = useTranslation('notes')
  const areaId = useId()
  const [linkOpen, setLinkOpen] = useState(false)
  const openLink = useRef(() => setLinkOpen(true))
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const placeholderRef = useRef('')
  placeholderRef.current = t('editor.placeholder')
  const emitted = useRef<NoteDocType>(value)

  const extensions = useMemo(() => noteExtensions(() => placeholderRef.current), [])
  const attributes = {
    id: areaId,
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-labelledby': labelledBy,
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
    ...(invalid ? { 'aria-invalid': 'true' } : {}),
    class: 'note-prose min-h-64 max-h-[60svh] overflow-y-auto px-3 py-2 outline-none',
  }
  const attributesKey = JSON.stringify(attributes)

  // Every option is kept referentially stable: Tiptap re-applies changed options on each render, and a redraw of the
  // view between two keystrokes (a parent re-render after each `onChange`) swallowed typed characters in jsdom.
  const initialContent = useRef(value as JSONContent)
  const editorProps = useMemo(
    () => ({
      attributes: JSON.parse(attributesKey) as Record<string, string>,
      // Ctrl/Cmd+K opens the link popover from the text.
      handleKeyDown: (_view: unknown, event: KeyboardEvent) => {
        if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
          event.preventDefault()
          openLink.current()
          return true
        }
        return false
      },
    }),
    // The first attributes are the mount's; later changes go through `setOptions` below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const onUpdate = useCallback(({ editor: e }: { editor: Editor }) => {
    const doc = e.getJSON() as unknown as NoteDocType
    emitted.current = doc
    onChangeRef.current(doc)
  }, [])

  const editor = useEditor({ immediatelyRender: false, extensions, content: initialContent.current, editorProps, onUpdate })

  // The problem text and the invalid mark follow the props; the editable element is ProseMirror's own.
  useEffect(() => {
    editor?.setOptions({ editorProps: { ...editorProps, attributes: JSON.parse(attributesKey) as Record<string, string> } })
  }, [editor, editorProps, attributesKey])

  // A value the parent changed on its own (a reset) replaces the text; the echo of what was typed does not.
  useEffect(() => {
    if (!editor || value === emitted.current) return
    if (JSON.stringify(value) === JSON.stringify(editor.getJSON())) return
    emitted.current = value
    editor.commands.setContent(value as JSONContent, { emitUpdate: false })
  }, [editor, value])

  // The placeholder is drawn at the next transaction; a language switch forces one.
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr)
  }, [editor, i18n.language])

  if (!editor) return null
  return (
    <div
      data-slot="note-editor"
      className={cn(
        'rounded-md border border-input focus-within:ring-[3px] focus-within:ring-ring/50',
        invalid && 'border-destructive',
      )}
    >
      <EditorToolbar editor={editor} controls={areaId} linkOpen={linkOpen} onLinkOpenChange={setLinkOpen} />
      <EditorContent editor={editor} />
    </div>
  )
}
