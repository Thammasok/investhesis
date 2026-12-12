import { isAllowedHref } from '@investhesis/domain'
import { Placeholder } from '@tiptap/extensions'
import StarterKit from '@tiptap/starter-kit'

/**
 * The editor's schema (stock-notes v1.0 FR-002, design.md NoteEditor): StarterKit cut down to the formatting the
 * domain's `NoteDoc` accepts. Anything pasted that is not in the schema is dropped by ProseMirror and its text kept.
 */
export function noteExtensions(placeholder: () => string) {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      underline: false,
      // No forced empty paragraph after a heading or list: it joined a select-all selection and broke the pressed state;
      // the gap cursor and the horizontal rule command already give a way out below a block.
      trailingNode: false,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        protocols: ['mailto'],
        isAllowedUri: (url) => isAllowedHref(url),
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
      },
    }),
    Placeholder.configure({ placeholder }),
  ]
}
