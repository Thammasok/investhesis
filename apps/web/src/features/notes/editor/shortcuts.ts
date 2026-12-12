const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)

/** Shows a Tiptap-style shortcut (`Mod-Shift-s`) the way the investor's keyboard names it: `Ctrl+Shift+S`, or `⌘⇧S` on a Mac. */
export function shortcutText(keys: string, mac: boolean = isMac()): string {
  const parts = keys.split('-')
  const key = (parts.pop() ?? '').toUpperCase()
  const mods = parts.map((p) => (mac ? ({ Mod: '⌘', Alt: '⌥', Shift: '⇧' } as Record<string, string>)[p] : ({ Mod: 'Ctrl', Alt: 'Alt', Shift: 'Shift' } as Record<string, string>)[p]))
  return mac ? [...mods, key].join('') : [...mods, key].join('+')
}
