# Test report: Favorite Stocks v1.0

Gate run on commit `b70caad` (2026-12-06), clean tree.

| Step | Result |
|---|---|
| `db:start` + `db:reset` | ok |
| `test:supabase` | 106/106 |
| `lint` | ok (warnings only, none new) |
| `typecheck` | ok |
| Vitest | domain 271/271, api 689/689, web 1,387 passed + 2 expected failures (of 1,389), scripts/e2e-lib 185/185 |
| `build` | ok |
| `test:e2e` | 418 failures, the same 418 as clean `main` (0 new) |

`fs-star.spec.ts` (TC-E-1770, 1771, 1773, 1776, 1778, 1779, 1780): 7/7 pass.

## Known limits

- The E2E baseline on this machine is 418 failures on `main` (axe contrast read mid-animation,
  `tl-entries` waits, `vcm-forms` and others). The gate was judged by diff against that baseline,
  so "green" means no new failure, not zero failures.
- Not automated yet: the axe / 360 px / keyboard walkers (`FS_STATES`, four variants), the
  TC-E cases for scope on `/concentration` and `/chains`, files and privacy, the F-6 race cases
  (TC-C-1775, TC-E-1775), and `pnpm test:report:fs`. The component-level behaviour is covered by
  `features/favorites/favorite-{star,views}.test.tsx`.
- The privacy API test asserts ticker and name stay out of the logs; the stock id does appear in the
  request-URL log line, as for every stock route.
- The catalogue size budget was raised from 40 kB to 44 kB (owner decision).
