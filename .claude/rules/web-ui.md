---
description: shadcn/ui before hand-written UI in apps/web
paths:
  - "apps/web/**"
---

# Web UI: shadcn/ui first

Owner decision, 2026-12-15 (PROC-R13): agents wrote their own UI where shadcn/ui had the part. Before
writing any UI element in `apps/web`, go down this list and stop at the first step that fits.

1. **Use what is installed.** `apps/web/src/components/ui/` (the shadcn components) and the shared
   components built on them: `components/data-table/`, `components/page-header.tsx`,
   `components/date-picker.tsx`, `components/page-skeleton.tsx`. Look there first, and at how another
   feature solved the same thing.
2. **Add it from shadcn.** When the part is not installed, look it up in the shadcn registry
   (components and blocks) and add it inside `apps/web`: `pnpm dlx shadcn@latest add <name>`. Check
   the current docs with Context7 before relying on a component's API. After adding: imports must
   use `@/lib/utils`; a block may need `--overwrite`, after which the `cn` import fix is re-applied;
   `hooks/use-mobile.ts` keeps this repo's version (`CLAUDE.md`, "`apps/web`").
3. **Compose shadcn parts.** A combobox is `Popover` + `Command`, a date picker is `Popover` +
   `Calendar`, a confirm is `AlertDialog`. Build the new component from these, in the feature's
   folder, or in `components/` once two features use it.
4. **Write it yourself only when steps 1-3 do not fit**, and say so: a comment above the component
   names the shadcn parts that were considered and why they do not fit (for example: a file drop
   zone, the note editor, the chain graph). The task report repeats it.

Also:

- No native `<button>`, `<input>`, `<select>`, `<textarea>`, `<dialog>` or `<table>` in feature code
  when `components/ui/` has the part. The exceptions are the hidden file input of a drop zone and
  the inside of a component covered by step 4.
  The web suite enforces it: `src/components/native-scan/native-element-scan.test.ts` (TC-U-1231..1236)
  fails on such an element outside `components/ui/`, naming the component to use. A real exception
  goes in `native-allowlist.ts` with its file, tag, count and reason; never add an entry just to get
  green, and remove an "as built" entry when its element moves to the shadcn component.
- Style with the theme tokens of `src/index.css` (`bg-primary`, `text-muted-foreground`), not with
  literal colours: the contrast suite was measured against them.
- Do not change a file in `components/ui/` for one feature's need: pass `className` or wrap it. A
  change there affects every screen and needs the a11y and contrast specs of every feature.
- Icons come from `lucide-react`.
- A design (`ux-design.md`) names the shadcn component, variant and size of every element; when the
  design names none, ask or apply this list, do not invent a look.
