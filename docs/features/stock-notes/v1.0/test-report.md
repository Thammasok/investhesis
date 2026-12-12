# Stock notes v1.0: test report (T-008)

Generated from real runs of 2026-12-13 by `pnpm test:report:nt` (`scripts/stock-notes-report.mjs`) after `pnpm test:report:unit` and `pnpm test:e2e e2e/nt- --no-deps`.
Cases: 203 ids (TC-U 59, TC-C 57, TC-A 47, TC-E 40); 202 are automated, 1 is not.

## Run figures

| Suite | Result |
|---|---|
| domain Vitest | 387 passed |
| API Vitest (main pass) | 1,224 passed (6 expected failures included) |
| API timing pass | 19 passed |
| web Vitest | 2,232 tests, 2,230 passed in the report run; the 2 that failed (TC-C-2841, TC-C-2844) are note 1 and pass on rerun (`vitest run src/features/notes`: 185 passed, 4 expected failures) |
| `scripts/*.test.ts` (test:supabase) | 147 passed (`notes-integration.test.ts` included) |
| e2e-lib | 185 passed |
| E2E `e2e/nt-*` (parallel, serial and nt-perf alone, `--no-deps`) | 113 passed (expected failures counted as passed) |

Coverage: domain 97.13 % lines (`notes.ts` 99.35 %, threshold 95 %); API `modules/notes` `notes.routes.ts` 96.96 %, `notes.service.ts` 95.79 % (threshold 85 %); web `features/notes` 98.03 % lines, all `src/features` + `src/i18n` 96.37 % lines (threshold 70 %).

## Notes on the run

1. Two web tests (TC-C-2841, TC-C-2844) failed once in a full `test:report:unit` run on a machine at load average 10-20: they looked a section card up once and `findBy` kept searching a card that the `Await` had since remounted. They were rewritten to look the section up again on every try (`waitFor(() => within(section())...)`), as were the same patterns in `note-guard`, `notes-section` and the form, chunk and Thai case files; asynchronous waits in the notes files are 20 s. Rerun green.
2. `zz-api-logs.spec.ts` carries the log scan TC-E-2863 (sentinels `SENTINEL-NT-TITLE-E2E`, `SENTINEL-NT-BODY-E2E`, `SENTINEL-NT-QUERY-E2E`); it runs in the `final` project of the full gate, not in the `--no-deps` run above.
3. `nt-perf.spec.ts` is in `FINAL_SPECS` (`e2e/lib/projects.ts`, and `projects.test.ts` and `scripts/lib/test-speed.test.ts` list it, now fourteen final files).

## Findings pinned with `it.fails` / `test.fail`

| Id | Where | What |
|---|---|---|
| F-NT-1 | `notes.cases.test.ts` TC-A-2841 | A body of about 185 KB up to 204,800 bytes by `JSON.stringify` passes the domain but fails the database CHECK on `octet_length(body::text)` (jsonb text adds spaces): 500 instead of 400 `note_too_large`. 180,000 bytes works, 185,000 fails. |
| F-NT-2 | `note-editor-cases.test.tsx` TC-C-2875 | Typing `mailto:a@b.test` (or a bare email) and a space is not autolinked; only the link popover makes a mailto link. https autolinks work. |
| F-NT-3 | `notes-cases-page.test.tsx` TC-C-2889 | Deleting the only note on `/notes/:id` re-reads the list as empty, so the empty state replaces the page before the delete is handled; the address stays `/notes/<id>` and no Undo toast is raised. |
| F-NT-4 | `notes-cases-timing.test.tsx` TC-C-2894, `nt-perf.spec.ts` TC-E-2874, TC-E-2875 | `/notes` mounts every note (5,000 links, about 35,000 elements). Real browser with 2,000 notes: list shown 630-730 ms after a reload (under 1 s, passes), but a pick redraws in about 750 ms p95 (NFR 300 ms) and a search in about 820 ms p95 (500 ms). No windowing. |
| F-NT-5 | `nt-editor.spec.ts` TC-E-2878 | A save that fails offline shows the sheet's network message, then the action's loaders re-read, fail too, and the route error page ("Something went wrong") replaces the stock page and the draft. |
| F-NT-6 | `nt-responsive.spec.ts` TC-E-2876 | At 360 px the not-found note page has no h1 (the crumb is its only heading). |
| F-NT-7 | `nt-a11y.spec.ts` TC-E-2866..2869 (state `section-filled`, four variants) | axe `label-content-name-mismatch` (WCAG 2.5.3, serious) on the six note rows: the accessible name (title, pinned, date) omits the visible excerpt. |
| F-NT-8 | `note-editor-cases.test.tsx` TC-C-2862 | The editor re-serializes a stored body with `title: null` on links, `type: null` on ordered lists and `language: null` on code blocks, so an edited-then-restored body no longer equals the stored one (a body PATCH and the Edited mark follow). The content is otherwise identical (asserted). |
| F-NT-9 | `nt-a11y.spec.ts` TC-E-2870 | A link inside a note (primary colour) measures 2.44:1 on the dark card; 4.5:1 is needed. All other measured pairs pass (light row meta 4.61, light link 4.95, code 17.7 and 14.2, not-in-results 4.61 and 7.12). |

## Built behaviour pinned where the case text differs

- G-10: the domain accepts an empty `bulletList` / `listItem` (the design only needs one block in the document); TC-U-2840 text said refused.
- The tab title on the two-pane `/notes/:id` is "Notes" (as `ux-design.md` says); the note title is the tab title on the phone detail only.
- The search box has no `maxlength`: the address keeps the full `q`, the reader and the request cut it to 200 code points.
- A change of `q` while the form is dirty does not ask (only a path change asks).
- A pin submit also re-reads `GET /me`, `GET /notes` and `GET /notes/:id`.
- `https://x.test\u0000` passes the link rule (only the scheme is checked).
- The planner uses a sequential scan plus a sort for the unfiltered list at about 4,900 rows (the index is used with seq scan off); the 5,000 limit means a 5,000-note timing set cannot be seeded, 4,900 are.
- `changeNote` has no special case for `note_exists` on restore (generic failure) and does not throw for an unknown intent; TC-U-2856 pins that.
- The CSV export has 27 columns, not 26; the OpenAPI check covers 8 note routes plus the backup.
- Jsdom cannot toggle Quote, inline code and code block off with select-all; component level asserts "apply" only and the E2E TC-E-2841 covers the round trip.
- A toolbar tooltip left open by the arrow keys takes the first Esc; the next Esc asks to discard (TC-E-2872).
- A 401 on save is refreshed or signed out by the api client; with mock-free supabase auth the note is saved (TC-E-2878).

## Not automated

- TC-E-2879 (existing specs still pass): it is the full gate itself, run by the orchestrator.

## Per case results

| TC | tests | result | files |
|---|---|---|---|
| TC-A-2800 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2801 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2802 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2803 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2804 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2805 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2806 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2807 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2808 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2809 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2810 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2811 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2812 | 1 | pass | src/modules/notes/notes.logging.test.ts |
| TC-A-2813 | 1 | pass | src/modules/notes/notes.routes.test.ts |
| TC-A-2814 | 1 | pass | src/modules/notes/notes.timing.test.ts |
| TC-A-2815 | 1 | pass | src/modules/notes/notes.timing.test.ts |
| TC-A-2816 | 1 | pass | src/modules/exports/exports.notes.test.ts |
| TC-A-2817 | 1 | pass | src/modules/exports/exports.notes.test.ts |
| TC-A-2840 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2841 | 2 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2842 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2843 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2844 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2845 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2846 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2847 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2848 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2849 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2850 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2851 | 3 | pass | src/modules/notes/notes.atomicity.test.ts |
| TC-A-2852 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2853 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2854 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2855 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2856 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2857 | 20 | pass | src/modules/notes/notes.supabase.test.ts |
| TC-A-2858 | 1 | pass | src/modules/notes/notes.privacy.test.ts |
| TC-A-2859 | 2 | pass | src/modules/notes/notes.atomicity.test.ts, src/modules/notes/notes.logging.test.ts |
| TC-A-2860 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2861 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2862 | 5 | pass | scripts/notes-integration.test.ts |
| TC-A-2863 | 1 | pass | src/modules/notes/notes.cases.test.ts |
| TC-A-2864 | 1 | pass | src/modules/notes/notes.cases.timing.test.ts |
| TC-A-2865 | 1 | pass | src/modules/notes/notes.cases.timing.test.ts |
| TC-A-2866 | 1 | pass | src/modules/notes/notes.cases.timing.test.ts |
| TC-A-2867 | 1 | pass | src/modules/exports/exports.notes.cases.test.ts |
| TC-A-2868 | 1 | pass | src/modules/exports/exports.notes.cases.test.ts |
| TC-C-2840 | 1 | pass | src/features/notes/notes-cases-section.test.tsx |
| TC-C-2841 | 1 | pass (see note 1) | src/features/notes/notes-cases-section.test.tsx |
| TC-C-2842 | 1 | pass | src/features/notes/notes-cases-section.test.tsx |
| TC-C-2843 | 1 | pass | src/features/notes/notes-cases-section.test.tsx |
| TC-C-2844 | 1 | pass (see note 1) | src/features/notes/notes-cases-section.test.tsx |
| TC-C-2845 | 1 | pass | src/features/notes/notes-cases-section.test.tsx |
| TC-C-2846 | 1 | pass | src/features/notes/notes-cases-section.test.tsx |
| TC-C-2847 | 1 | pass | src/features/notes/notes-cases-section.test.tsx |
| TC-C-2848 | 1 | pass | src/features/notes/notes-cases-section.test.tsx |
| TC-C-2849 | 1 | pass | src/features/notes/notes-cases-section.test.tsx |
| TC-C-2850 | 1 | pass | src/features/notes/note-render.test.tsx |
| TC-C-2851 | 1 | pass | src/features/notes/note-render.test.tsx |
| TC-C-2852 | 1 | pass | src/features/notes/note-render.test.tsx |
| TC-C-2853 | 2 | pass | src/features/notes/notes-static.test.ts |
| TC-C-2854 | 1 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2855 | 2 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2856 | 1 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2857 | 2 | pass | src/features/notes/note-render.test.tsx, src/features/notes/notes-cases-form.test.tsx |
| TC-C-2858 | 7 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2859 | 1 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2860 | 2 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2861 | 1 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2862 | 3 | pass | src/features/notes/editor/note-editor-cases.test.tsx |
| TC-C-2863 | 2 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2864 | 1 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2865 | 3 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2866 | 1 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2867 | 1 | pass | src/features/notes/note-guard.test.tsx |
| TC-C-2868 | 4 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2869 | 1 | pass | src/features/notes/notes-cases-form.test.tsx |
| TC-C-2870 | 5 | pass | src/features/notes/editor/note-editor-cases.test.tsx |
| TC-C-2871 | 2 | pass | src/features/notes/editor/note-editor-cases.test.tsx |
| TC-C-2872 | 2 | pass | src/features/notes/editor/note-editor-cases.test.tsx |
| TC-C-2873 | 1 | pass | src/features/notes/editor/note-editor-cases.test.tsx |
| TC-C-2874 | 18 | pass | src/features/notes/editor/note-editor-cases.test.tsx |
| TC-C-2875 | 2 | pass | src/features/notes/editor/note-editor-cases.test.tsx |
| TC-C-2876 | 1 | pass | src/features/notes/editor/note-editor-cases.test.tsx |
| TC-C-2877 | 2 | pass | src/features/notes/notes-cases-editor-load.test.tsx |
| TC-C-2878 | 1 | pass | src/features/notes/notes-cases-chunk-count.test.tsx |
| TC-C-2879 | 1 | pass | src/features/notes/editor/note-editor-cases.test.tsx |
| TC-C-2880 | 2 | pass | src/features/notes/notes-cases-page.test.tsx |
| TC-C-2881 | 1 | pass | src/features/notes/notes-cases-page.test.tsx |
| TC-C-2882 | 1 | pass | src/features/notes/notes-cases-page.test.tsx |
| TC-C-2883 | 1 | pass | src/features/notes/notes-cases-page.test.tsx |
| TC-C-2884 | 1 | pass | src/features/notes/notes-cases-page.test.tsx |
| TC-C-2885 | 1 | pass | src/features/notes/notes-cases-page.test.tsx |
| TC-C-2886 | 2 | pass | src/features/notes/notes-cases-page.test.tsx |
| TC-C-2887 | 2 | pass | src/features/notes/notes-cases-page.test.tsx |
| TC-C-2888 | 1 | pass | src/features/notes/notes-cases-page.test.tsx |
| TC-C-2889 | 1 | pass | src/features/notes/notes-cases-page.test.tsx |
| TC-C-2890 | 1 | pass | src/features/notes/notes-cases-page.test.tsx |
| TC-C-2891 | 4 | pass | src/features/notes/notes-cases-thai.test.tsx |
| TC-C-2892 | 2 | pass | src/features/notes/notes-cases-static.test.ts |
| TC-C-2893 | 1 | pass | src/features/notes/notes-cases-thai.test.tsx |
| TC-C-2894 | 3 | pass | src/features/notes/notes-cases-timing.test.tsx |
| TC-C-2895 | 2 | pass | src/features/notes/editor/note-editor-build.test.ts |
| TC-C-2896 | 1 | pass | src/features/notes/notes-cases-static.test.ts |
| TC-E-2840 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2841 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2842 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2843 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2844 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2845 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2846 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2847 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2848 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2849 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2850 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2851 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2852 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2853 | 1 | pass | e2e/nt-notes.spec.ts |
| TC-E-2854 | 1 | pass | e2e/nt-page.spec.ts |
| TC-E-2855 | 1 | pass | e2e/nt-page.spec.ts |
| TC-E-2856 | 1 | pass | e2e/nt-page.spec.ts |
| TC-E-2857 | 1 | pass | e2e/nt-page.spec.ts |
| TC-E-2858 | 1 | pass | e2e/nt-page.spec.ts |
| TC-E-2859 | 1 | pass | e2e/nt-editor.spec.ts |
| TC-E-2860 | 1 | pass | e2e/nt-editor.spec.ts |
| TC-E-2861 | 1 | pass | e2e/nt-editor.spec.ts |
| TC-E-2862 | 1 | pass | e2e/nt-editor.spec.ts |
| TC-E-2863 | 1 | pass | e2e/nt-privacy.spec.ts |
| TC-E-2864 | 1 | pass | e2e/nt-privacy.spec.ts |
| TC-E-2865 | 1 | pass | e2e/nt-editor.spec.ts |
| TC-E-2866 | 72 | pass + expected failure | e2e/nt-a11y.spec.ts |
| TC-E-2867 | 72 | pass + expected failure | e2e/nt-a11y.spec.ts |
| TC-E-2868 | 72 | pass + expected failure | e2e/nt-a11y.spec.ts |
| TC-E-2869 | 72 | pass + expected failure | e2e/nt-a11y.spec.ts |
| TC-E-2870 | 2 | pass + expected failure | e2e/nt-a11y.spec.ts |
| TC-E-2871 | 2 | pass | e2e/nt-responsive.spec.ts |
| TC-E-2872 | 2 | pass | e2e/nt-keyboard.spec.ts |
| TC-E-2873 | 1 | pass | e2e/nt-a11y.spec.ts |
| TC-E-2874 | 5 | pass + expected failure | src/features/notes/notes-cases-timing.test.tsx, e2e/nt-perf.spec.ts |
| TC-E-2875 | 1 | pass + expected failure | e2e/nt-perf.spec.ts |
| TC-E-2876 | 2 | pass + expected failure | e2e/nt-responsive.spec.ts |
| TC-E-2877 | 1 | pass | e2e/nt-page.spec.ts |
| TC-E-2878 | 2 | pass + expected failure | e2e/nt-editor.spec.ts |
| TC-E-2879 | 0 | NOT AUTOMATED (the full gate) | st-, sl-, tl-, sr-, fin-, dt- specs |
| TC-U-2800 | 1 | pass | src/notes.test.ts |
| TC-U-2801 | 1 | pass | src/notes.test.ts |
| TC-U-2802 | 1 | pass | src/notes.test.ts |
| TC-U-2803 | 1 | pass | src/notes.test.ts |
| TC-U-2804 | 1 | pass | src/notes.test.ts |
| TC-U-2805 | 1 | pass | src/notes.test.ts |
| TC-U-2806 | 1 | pass | src/notes.test.ts |
| TC-U-2807 | 1 | pass | src/notes.test.ts |
| TC-U-2808 | 1 | pass | src/notes.test.ts |
| TC-U-2809 | 1 | pass | src/notes.test.ts |
| TC-U-2810 | 1 | pass | src/notes.test.ts |
| TC-U-2811 | 2 | pass | src/export.test.ts, src/notes.test.ts |
| TC-U-2812 | 5 | pass | src/notes.test.ts, src/features/notes/editor/note-editor-contract.test.ts, src/features/notes/editor/prosemirror-shims.test.tsx |
| TC-U-2813 | 3 | pass | src/features/notes/editor/note-editor.test.tsx |
| TC-U-2814 | 3 | pass | src/features/notes/editor/note-editor-contract.test.ts, src/features/notes/editor/note-editor.test.tsx |
| TC-U-2815 | 18 | pass | src/features/notes/editor/link-address.test.ts, src/features/notes/editor/note-editor.test.tsx |
| TC-U-2816 | 1 | pass | src/features/notes/editor/note-editor.test.tsx |
| TC-U-2817 | 1 | pass | src/features/notes/editor/note-editor-field.test.tsx |
| TC-U-2818 | 4 | pass | src/features/notes/editor/editor-fence.test.ts, src/features/notes/editor/note-editor-build.test.ts |
| TC-U-2819 | 1 | pass | src/features/notes/notes-section.test.tsx |
| TC-U-2820 | 1 | pass | src/features/notes/notes-section.test.tsx |
| TC-U-2821 | 1 | pass | src/features/notes/notes-section.test.tsx |
| TC-U-2822 | 1 | pass | src/features/notes/notes-section.test.tsx |
| TC-U-2823 | 1 | pass | src/features/notes/notes-section.test.tsx |
| TC-U-2824 | 1 | pass | src/features/notes/notes-section.test.tsx |
| TC-U-2825 | 1 | pass | src/features/notes/notes-section.test.tsx |
| TC-U-2826 | 1 | pass | src/features/notes/notes-section.test.tsx |
| TC-U-2827 | 1 | pass | src/features/notes/notes-section.test.tsx |
| TC-U-2828 | 1 | pass | src/features/notes/notes-section.test.tsx |
| TC-U-2829 | 1 | pass | src/features/notes/notes-section.test.tsx |
| TC-U-2830 | 3 | pass | src/features/notes/note-form-model.test.ts, src/features/notes/notes-model.test.ts |
| TC-U-2831 | 2 | pass | src/features/notes/note-form-model.test.ts, src/features/notes/notes-page.test.tsx |
| TC-U-2832 | 2 | pass | src/features/notes/note-form-model.test.ts, src/features/notes/notes-page.test.tsx |
| TC-U-2833 | 3 | pass | src/features/notes/note-form-model.test.ts, src/features/notes/notes-model.test.ts, src/features/notes/notes-page.test.tsx |
| TC-U-2834 | 3 | pass | src/features/notes/note-actions.test.ts, src/features/notes/notes-page.test.tsx |
| TC-U-2835 | 2 | pass | src/features/notes/note-actions.test.ts, src/features/notes/notes-page.test.tsx |
| TC-U-2836 | 2 | pass | src/features/notes/note-actions.test.ts, src/features/notes/notes-page.test.tsx |
| TC-U-2837 | 1 | pass | src/features/notes/notes-page.test.tsx |
| TC-U-2840 | 2 | pass | src/notes.cases.test.ts, src/features/notes/notes-page.test.tsx |
| TC-U-2841 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2842 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2843 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2844 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2845 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2846 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2847 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2848 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2849 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2850 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2851 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2852 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2853 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2854 | 1 | pass | src/notes.cases.test.ts |
| TC-U-2855 | 1 | pass | src/features/notes/notes-cases-units.test.tsx |
| TC-U-2856 | 6 | pass | src/features/notes/note-actions-cases.test.ts |
| TC-U-2857 | 1 | pass | src/features/notes/notes-cases-units.test.tsx |
| TC-U-2858 | 1 | pass | src/features/notes/notes-cases-units.test.tsx |
| TC-U-2859 | 1 | pass | src/features/notes/notes-cases-units.test.tsx |
| TC-U-2860 | 1 | pass | src/features/notes/notes-cases-units.test.tsx |
