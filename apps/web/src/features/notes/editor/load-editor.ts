/** The single dynamic import of the editor (stock-notes v1.0): Tiptap and ProseMirror stay out of the entry chunk. Its own file so a test can stand in for the chunk. */
export const loadNoteEditor = () => import('./note-editor')
