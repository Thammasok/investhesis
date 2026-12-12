import type { Editor } from '@tiptap/react'
import { useEditorState } from '@tiptap/react'
import {
  BoldIcon,
  CodeIcon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  MinusIcon,
  QuoteIcon,
  Redo2Icon,
  SquareCodeIcon,
  StrikethroughIcon,
  Undo2Icon,
  type LucideIcon,
} from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Popover, PopoverTrigger } from '@/components/ui/popover'
import { Separator } from '@/components/ui/separator'
import { Toggle } from '@/components/ui/toggle'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { LinkPopover } from './link-popover'
import { shortcutText } from './shortcuts'

type ButtonKey = 'heading2' | 'heading3' | 'bold' | 'italic' | 'strike' | 'bulletList' | 'orderedList' | 'blockquote' | 'code' | 'codeBlock' | 'link' | 'rule' | 'undo' | 'redo'

type Spec = {
  key: ButtonKey
  icon: LucideIcon
  /** Tiptap's own key for it, shown in the tooltip. */
  shortcut?: string
  /** Runs the command; returns nothing, the editor re-reads its state. */
  run?: (editor: Editor) => void
  active?: (editor: Editor) => boolean
}

const chain = (editor: Editor) => editor.chain().focus()

// FR-002 order. Groups are separated in the bar; `link` is drawn by the toolbar itself (it opens the popover).
const GROUPS: Spec[][] = [
  [
    { key: 'heading2', icon: Heading2Icon, shortcut: 'Mod-Alt-2', run: (e) => void chain(e).toggleHeading({ level: 2 }).run(), active: (e) => e.isActive('heading', { level: 2 }) },
    { key: 'heading3', icon: Heading3Icon, shortcut: 'Mod-Alt-3', run: (e) => void chain(e).toggleHeading({ level: 3 }).run(), active: (e) => e.isActive('heading', { level: 3 }) },
  ],
  [
    { key: 'bold', icon: BoldIcon, shortcut: 'Mod-b', run: (e) => void chain(e).toggleBold().run(), active: (e) => e.isActive('bold') },
    { key: 'italic', icon: ItalicIcon, shortcut: 'Mod-i', run: (e) => void chain(e).toggleItalic().run(), active: (e) => e.isActive('italic') },
    { key: 'strike', icon: StrikethroughIcon, shortcut: 'Mod-Shift-s', run: (e) => void chain(e).toggleStrike().run(), active: (e) => e.isActive('strike') },
  ],
  [
    { key: 'bulletList', icon: ListIcon, shortcut: 'Mod-Shift-8', run: (e) => void chain(e).toggleBulletList().run(), active: (e) => e.isActive('bulletList') },
    { key: 'orderedList', icon: ListOrderedIcon, shortcut: 'Mod-Shift-7', run: (e) => void chain(e).toggleOrderedList().run(), active: (e) => e.isActive('orderedList') },
    { key: 'blockquote', icon: QuoteIcon, shortcut: 'Mod-Shift-b', run: (e) => void chain(e).toggleBlockquote().run(), active: (e) => e.isActive('blockquote') },
  ],
  [
    { key: 'code', icon: CodeIcon, shortcut: 'Mod-e', run: (e) => void chain(e).toggleCode().run(), active: (e) => e.isActive('code') },
    { key: 'codeBlock', icon: SquareCodeIcon, shortcut: 'Mod-Alt-c', run: (e) => void chain(e).toggleCodeBlock().run(), active: (e) => e.isActive('codeBlock') },
    { key: 'link', icon: LinkIcon, shortcut: 'Mod-k', active: (e) => e.isActive('link') },
    { key: 'rule', icon: MinusIcon, run: (e) => void chain(e).setHorizontalRule().run() },
  ],
  [
    { key: 'undo', icon: Undo2Icon, shortcut: 'Mod-z', run: (e) => void chain(e).undo().run() },
    { key: 'redo', icon: Redo2Icon, shortcut: 'Mod-Shift-z', run: (e) => void chain(e).redo().run() },
  ],
]
const ALL_KEYS = GROUPS.flat().map((s) => s.key)

// Keeps the editor's selection: a mouse press on a toolbar button must not move focus out of the text.
const keepEditorFocus = (e: MouseEvent) => e.preventDefault()

type Props = {
  editor: Editor
  /** The editable area's id, for `aria-controls`. */
  controls: string
  linkOpen: boolean
  onLinkOpenChange: (open: boolean) => void
}

/** The formatting bar (FR-002): one tab stop, arrow keys, Home and End move between the buttons (WAI-ARIA toolbar). */
export function EditorToolbar({ editor, controls, linkOpen, onLinkOpenChange }: Props) {
  const { t } = useTranslation('notes')
  const barRef = useRef<HTMLDivElement>(null)
  const [stop, setStop] = useState<ButtonKey>('heading2')

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      pressed: GROUPS.flat().filter((s) => s.active?.(e)).map((s) => s.key),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  })
  const disabled = new Set<ButtonKey>([...(state.canUndo ? [] : (['undo'] as const)), ...(state.canRedo ? [] : (['redo'] as const))])
  // A tab stop on a disabled button would leave the bar unreachable: fall back to the first enabled one.
  const tabStop = disabled.has(stop) ? (ALL_KEYS.find((k) => !disabled.has(k)) ?? stop) : stop

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // The link popover is portalled but its events still bubble here; only the bar's own buttons roam.
    if (!(e.target as HTMLElement).closest('[data-tb-item]')) return
    const items = Array.from(barRef.current?.querySelectorAll<HTMLElement>('[data-tb-item]:not(:disabled)') ?? [])
    const at = items.indexOf(e.target as HTMLElement)
    const next = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null
    if (next === null || items.length === 0) return
    e.preventDefault()
    items[(next + items.length) % items.length]?.focus()
  }

  const mark = (key: ButtonKey) => ({
    'data-tb-item': key,
    tabIndex: key === tabStop ? 0 : -1,
    onFocus: () => setStop(key),
    onMouseDown: keepEditorFocus,
  })

  const button = (spec: Spec) => {
    const name = t(`editor.buttons.${spec.key}`)
    const tip = spec.shortcut ? t('editor.tooltip', { name, shortcut: shortcutText(spec.shortcut) }) : name
    const pressed = state.pressed.includes(spec.key)
    const isAction = spec.run !== undefined && spec.active === undefined
    const icon = <spec.icon aria-hidden="true" />
    const trigger = isAction ? (
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={name}
        disabled={disabled.has(spec.key)}
        onClick={() => {
          spec.run?.(editor)
          // A button that disables itself (undo at the oldest step) must not drop focus on the page.
          if ((spec.key === 'undo' && !editor.can().undo()) || (spec.key === 'redo' && !editor.can().redo())) editor.commands.focus()
        }}
        {...mark(spec.key)}
      >
        {icon}
      </Button>
    ) : (
      <Toggle size="sm" aria-label={name} pressed={pressed} onPressedChange={() => spec.run?.(editor)} {...mark(spec.key)}>
        {icon}
      </Toggle>
    )
    const wrapped = (
      <Tooltip>
        <TooltipTrigger asChild>{spec.key === 'link' ? <PopoverTrigger asChild>{trigger}</PopoverTrigger> : trigger}</TooltipTrigger>
        <TooltipContent>{tip}</TooltipContent>
      </Tooltip>
    )
    if (spec.key !== 'link') return wrapped
    return (
      <Popover open={linkOpen} onOpenChange={onLinkOpenChange}>
        {wrapped}
        {linkOpen ? <LinkPopover editor={editor} onClose={() => onLinkOpenChange(false)} /> : null}
      </Popover>
    )
  }

  return (
    <TooltipProvider delayDuration={400}>
      <div
        ref={barRef}
        role="toolbar"
        aria-label={t('editor.toolbar')}
        aria-controls={controls}
        onKeyDown={onKeyDown}
        className="flex flex-wrap items-center gap-0.5 border-b p-1"
      >
        {GROUPS.map((group, i) => (
          <div key={group[0]?.key} className="flex items-center gap-0.5">
            {i > 0 ? <Separator orientation="vertical" className="mx-1 h-5" /> : null}
            {group.map((spec) => (
              <span key={spec.key} className="contents">
                {button(spec)}
              </span>
            ))}
          </div>
        ))}
      </div>
    </TooltipProvider>
  )
}
