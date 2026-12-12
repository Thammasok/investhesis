import type { Editor } from '@tiptap/react'
import { TriangleAlertIcon } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PopoverContent } from '@/components/ui/popover'
import { normaliseLinkAddress } from './link-address'

type Props = {
  editor: Editor
  onClose: () => void
}

/** The body of the link popover: mounts when it opens, so every opening starts from the link under the cursor. */
export function LinkPopover({ editor, onClose }: Props) {
  const { t } = useTranslation('notes')
  const id = useId()
  const existing = (editor.getAttributes('link') as { href?: string }).href ?? ''
  const [address, setAddress] = useState(existing)
  const [refused, setRefused] = useState(false)

  const save = (e: FormEvent) => {
    // The popover is portalled, but React still bubbles its events to a note form around the editor.
    e.preventDefault()
    e.stopPropagation()
    const href = normaliseLinkAddress(address)
    if (href === null) {
      setRefused(true)
      return
    }
    const link = { type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }
    if (editor.state.selection.empty && !editor.isActive('link')) editor.chain().focus().insertContent(link).run()
    else editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
    onClose()
  }

  const remove = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run()
    onClose()
  }

  return (
    <PopoverContent className="w-80" align="start" onCloseAutoFocus={(e) => { e.preventDefault(); editor.commands.focus() }}>
      <form onSubmit={save} noValidate className="flex flex-col gap-2">
        <Label htmlFor={id}>{t('editor.link.address')}</Label>
        <Input
          id={id}
          type="text"
          inputMode="url"
          autoComplete="off"
          value={address}
          aria-invalid={refused || undefined}
          aria-describedby={`${id}-hint`}
          onChange={(e) => {
            setAddress(e.target.value)
            setRefused(false)
          }}
        />
        <p id={`${id}-hint`} className={refused ? 'flex items-start gap-1.5 text-xs font-medium text-foreground' : 'text-xs text-muted-foreground'} data-state={refused ? 'error' : undefined}>
          {refused ? <TriangleAlertIcon aria-hidden="true" className="mt-px size-3.5 shrink-0 text-destructive" /> : null}
          {refused ? t('editor.link.invalid') : t('editor.link.hint')}
        </p>
        <div className="flex justify-end gap-2">
          {existing !== '' ? (
            <Button type="button" variant="outline" size="sm" onClick={remove}>
              {t('editor.link.remove')}
            </Button>
          ) : null}
          <Button type="submit" size="sm">
            {t('editor.link.save')}
          </Button>
        </div>
      </form>
    </PopoverContent>
  )
}
