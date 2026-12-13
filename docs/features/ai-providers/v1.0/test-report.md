---
version: 1.0
status: active
date: 2026-12-13
requires: test-cases.md
---

# Test report: AI Providers v1.0 (T-007)

Generated from `pnpm test:report:unit` (all Vitest suites) and `pnpm test:e2e` on the `ai-*` specs, then `pnpm test:report:ai`.
The full Investhesis gate is run by the orchestrator, not by T-007.

## Run figures

| Run | Result |
|---|---|
| Vitest domain / API / API timing / web | 400 / 1,388 / 21 / 2,295 passed, 0 failed |
| Vitest e2e-lib / scripts | 185 passed (after listing `ai-perf` among the final specs) / 149 passed, 1 timed out under load (see "Gate risks") |
| E2E `ai-providers ai-privacy ai-a11y ai-responsive ai-keyboard ai-perf` (`--no-deps`) | 98 passed, 0 failed |
| Coverage `src/modules/ai-connections/` | 99.4 % lines (threshold 85 %) |
| Coverage `src/integrations/ai/` | 100 % lines (threshold 85 %) |

## Pass/fail per case

| TC | tests | result | files |
|---|---|---|---|
| TC-A-2900 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2901 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2902 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2903 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2904 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2905 | 2 | pass | src/modules/ai-connections/ai-connections.routes.test.ts, src/modules/ai-connections/check-limiter.test.ts |
| TC-A-2906 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2907 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2908 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2909 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2910 | 1 | pass | src/modules/ai-connections/ai-connections.privacy.test.ts |
| TC-A-2911 | 1 | pass | src/db/ai-connections.constraints.test.ts |
| TC-A-2920 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2921 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2922 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2923 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2924 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2925 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2926 | 6 | pass | src/modules/ai-connections/ai-connections.cases.test.ts |
| TC-A-2927 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2928 | 16 | pass | src/modules/ai-connections/ai-connections.routes.test.ts, src/modules/ai-connections/ai-connections.supabase.test.ts |
| TC-A-2929 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2930 | 1 | pass | src/modules/ai-connections/ai-connections.cases.test.ts |
| TC-A-2931 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2932 | 2 | pass | src/modules/ai-connections/ai-connections.privacy.test.ts, src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2933 | 2 | pass | src/modules/ai-connections/ai-connections.cases.test.ts |
| TC-A-2934 | 2 | pass | src/modules/ai-connections/ai-connections.routes.test.ts, src/modules/ai-connections/check-limiter.test.ts |
| TC-A-2935 | 16 | pass | src/modules/ai-connections/ai-connections.routes.test.ts, src/modules/ai-connections/ai-connections.supabase.test.ts |
| TC-A-2936 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2937 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2938 | 1 | pass | src/modules/ai-connections/ai-connections.cases.test.ts |
| TC-A-2939 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2940 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2941 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2942 | 2 | pass | src/modules/ai-connections/ai-connections.logging.test.ts, src/modules/ai-connections/ai-connections.privacy.test.ts |
| TC-A-2943 | 1 | pass | src/modules/ai-connections/ai-connections.privacy.test.ts |
| TC-A-2944 | 1 | pass | src/modules/ai-connections/ai-connections.privacy.test.ts |
| TC-A-2945 | 1 | pass | src/modules/ai-connections/ai-connections.privacy.test.ts |
| TC-A-2946 | 1 | pass | src/modules/ai-connections/ai-connections.privacy.test.ts |
| TC-A-2947 | 1 | pass | src/modules/ai-connections/ai-connections.routes.test.ts |
| TC-A-2948 | 1 | pass | src/modules/ai-connections/ai-connections.cases.test.ts |
| TC-A-2949 | 2 | pass | src/db/ai-connections.constraints.test.ts |
| TC-A-2950 | 3 | pass | scripts/ai-connections-integration.test.ts |
| TC-A-2951 | 2 | pass | src/modules/ai-connections/ai-connections.timing.test.ts |
| TC-C-2920 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-C-2921 | 1 | pass | src/features/ai-providers/ai-cases.test.tsx |
| TC-C-2922 | 3 | pass | src/features/ai-providers/ai-cases.test.tsx, src/features/ai-providers/ai-page.test.tsx |
| TC-C-2923 | 3 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-C-2924 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-C-2925 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-C-2926 | 2 | pass | src/features/ai-providers/ai-cases.test.tsx |
| TC-C-2927 | 3 | pass | src/features/ai-providers/ai-cases.test.tsx, src/features/ai-providers/ai-page.test.tsx |
| TC-C-2928 | 1 | pass | src/features/ai-providers/ai-cases.test.tsx |
| TC-C-2929 | 2 | pass | src/features/ai-providers/ai-cases.test.tsx, src/features/ai-providers/ai-page.test.tsx |
| TC-C-2930 | 2 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-C-2931 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-C-2932 | 3 | pass | src/features/ai-providers/ai-cases.test.tsx, src/features/ai-providers/ai-page.test.tsx |
| TC-C-2933 | 1 | pass | src/features/ai-providers/ai-cases.test.tsx |
| TC-C-2934 | 3 | pass | src/features/ai-providers/ai-cases.test.tsx, src/features/ai-providers/ai-page.test.tsx |
| TC-C-2935 | 2 | pass | src/features/ai-providers/ai-cases.test.tsx |
| TC-C-2936 | 1 | pass | src/features/ai-providers/ai-cases.test.tsx |
| TC-C-2937 | 2 | pass | src/features/ai-providers/ai-cases.test.tsx |
| TC-C-2938 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-C-2939 | 1 | pass | src/features/ai-providers/ai-cases.test.tsx |
| TC-C-2940 | 1 | pass | src/features/ai-providers/ai-cases.test.tsx |
| TC-C-2941 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-C-2942 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-C-2943 | 1 | pass | src/features/ai-providers/ai-timing.test.tsx |
| TC-C-2944 | 1 | pass | src/features/ai-providers/ai-cases.test.tsx |
| TC-C-2945 | 1 | pass | src/features/ai-providers/ai-cases.test.tsx |
| TC-C-2946 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-C-2947 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-C-2948 | 1 | pass | src/features/ai-providers/ai-cases.test.tsx |
| TC-C-2949 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-C-2950 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-E-2920 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2921 | 2 | pass | e2e/ai-providers.spec.ts |
| TC-E-2922 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2923 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2924 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2925 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2926 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2927 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2928 | 1 | pass | e2e/ai-privacy.spec.ts |
| TC-E-2929 | 1 | pass | e2e/ai-privacy.spec.ts |
| TC-E-2930 | 1 | pass | e2e/ai-privacy.spec.ts |
| TC-E-2931 | 0 | NOT AUTOMATED |  |
| TC-E-2932 | 1 | pass | e2e/ai-privacy.spec.ts |
| TC-E-2933 | 2 | pass | e2e/ai-keyboard.spec.ts |
| TC-E-2934 | 48 | pass | e2e/ai-a11y.spec.ts |
| TC-E-2935 | 1 | pass | e2e/ai-a11y.spec.ts |
| TC-E-2936 | 24 | pass | e2e/ai-responsive.spec.ts |
| TC-E-2937 | 1 | pass | e2e/ai-responsive.spec.ts |
| TC-E-2938 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2939 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2940 | 1 | pass | e2e/ai-perf.spec.ts |
| TC-E-2941 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2942 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2943 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2944 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-E-2945 | 1 | pass | e2e/ai-privacy.spec.ts |
| TC-E-2946 | 1 | pass | e2e/ai-providers.spec.ts |
| TC-U-2900 | 1 | pass | src/ai-providers.test.ts |
| TC-U-2901 | 1 | pass | src/ai-providers.test.ts |
| TC-U-2902 | 1 | pass | src/ai-providers.test.ts |
| TC-U-2903 | 1 | pass | src/ai-providers.test.ts |
| TC-U-2904 | 1 | pass | src/ai-providers.test.ts |
| TC-U-2905 | 1 | pass | src/config/env.test.ts |
| TC-U-2906 | 1 | pass | src/lib/secret-box.test.ts |
| TC-U-2907 | 1 | pass | src/lib/secret-box.test.ts |
| TC-U-2908 | 4 | pass | src/integrations/ai/anthropic.adapter.test.ts, src/integrations/ai/fake.adapter.test.ts, src/integrations/ai/gemini.adapter.test.ts, src/integrations/ai/openai.adapter.test.ts |
| TC-U-2909 | 63 | pass | src/integrations/ai/anthropic.adapter.test.ts, src/integrations/ai/gemini.adapter.test.ts, src/integrations/ai/openai.adapter.test.ts |
| TC-U-2910 | 3 | pass | src/integrations/ai/anthropic.adapter.test.ts, src/integrations/ai/gemini.adapter.test.ts, src/integrations/ai/openai.adapter.test.ts |
| TC-U-2911 | 3 | pass | src/integrations/ai/anthropic.adapter.test.ts, src/integrations/ai/gemini.adapter.test.ts, src/integrations/ai/openai.adapter.test.ts |
| TC-U-2912 | 2 | pass | src/integrations/ai/fake.adapter.test.ts |
| TC-U-2913 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-U-2914 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-U-2915 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-U-2916 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-U-2917 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-U-2918 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-U-2919 | 1 | pass | src/features/ai-providers/ai-page.test.tsx |
| TC-U-2920 | 6 | pass | src/ai-providers.cases.test.ts |
| TC-U-2921 | 1 | pass | src/ai-providers.test.ts |
| TC-U-2922 | 1 | pass | src/ai-providers.cases.test.ts |
| TC-U-2923 | 1 | pass | src/ai-providers.cases.test.ts |
| TC-U-2924 | 9 | pass | src/features/ai-providers/ai-units-cases.test.tsx |
| TC-U-2925 | 2 | pass | src/ai-providers.cases.test.ts |
| TC-U-2926 | 1 | pass | src/lib/secret-box.test.ts |
| TC-U-2927 | 1 | pass | src/lib/secret-box.test.ts |
| TC-U-2928 | 1 | pass | src/config/env.test.ts |
| TC-U-2929 | 3 | pass | src/integrations/ai/anthropic.adapter.test.ts, src/integrations/ai/gemini.adapter.test.ts, src/integrations/ai/openai.adapter.test.ts |
| TC-U-2930 | 3 | pass | src/integrations/ai/anthropic.adapter.test.ts, src/integrations/ai/gemini.adapter.test.ts, src/integrations/ai/openai.adapter.test.ts |
| TC-U-2931 | 3 | pass | src/integrations/ai/anthropic.adapter.test.ts, src/integrations/ai/gemini.adapter.test.ts, src/integrations/ai/openai.adapter.test.ts |
| TC-U-2932 | 3 | pass | src/integrations/ai/anthropic.adapter.test.ts, src/integrations/ai/gemini.adapter.test.ts, src/integrations/ai/openai.adapter.test.ts |
| TC-U-2933 | 3 | pass | src/integrations/ai/anthropic.adapter.test.ts, src/integrations/ai/gemini.adapter.test.ts, src/integrations/ai/openai.adapter.test.ts |
| TC-U-2934 | 3 | pass | src/integrations/ai/anthropic.adapter.test.ts, src/integrations/ai/gemini.adapter.test.ts, src/integrations/ai/openai.adapter.test.ts |
| TC-U-2935 | 3 | pass | src/integrations/ai/anthropic.adapter.test.ts, src/integrations/ai/gemini.adapter.test.ts, src/integrations/ai/openai.adapter.test.ts |
| TC-U-2936 | 3 | pass | src/integrations/ai/anthropic.adapter.test.ts, src/integrations/ai/gemini.adapter.test.ts, src/integrations/ai/openai.adapter.test.ts |
| TC-U-2937 | 2 | pass | src/modules/ai-connections/check-limiter.test.ts |
| TC-U-2938 | 1 | pass | src/integrations/ai/fake.adapter.test.ts |
| TC-U-2939 | 2 | pass | src/integrations/ai/hosts.fence.test.ts |
| TC-U-2940 | 2 | pass | src/features/ai-providers/ai-cases.test.tsx, src/features/ai-providers/ai-units-cases.test.tsx |
| TC-U-2941 | 3 | pass | src/features/ai-providers/ai-units-cases.test.tsx |
| TC-U-2942 | 4 | pass | src/features/ai-providers/ai-units-cases.test.tsx |

`TC-E-2931` is a test of `zz-api-logs.spec.ts` (the `final` project); it passed when that file ran alone and is exercised by the gate's full run, so the table above (built from a run without `final`) lists it as not automated.
The ids `TC-A-2912..2919` have no case anywhere (the plan numbers its API cases 2900..2911 and this file starts at 2920).

## Findings pinned with `it.fails` (product code unchanged)

| Id | Case | Finding |
|---|---|---|
| F-AI-1 | TC-U-2937 | `check-limiter.ts` never removes an idle investor's entry, so the map grows with every investor who ever checked a key. Not observable from outside; the case reads the source for a `taken.delete(`. |
| F-AI-2 | TC-U-2941 | `CheckStatus` writes an unreadable `checkedAt` back as raw text in the `time` element instead of leaving the time out. |
| F-AI-3 | TC-U-2942 | The web passes `Retry-After` through; 61 or more seconds are worded as given, not clamped to 1..60 (the API itself never sends more than 60). |
| F-AI-4 | TC-C-2937 | The Connect dialog footer has Save before Cancel in the DOM, so Tab reaches Save first while from `sm` Cancel sits on its left. |

## Decisions pinned as built (not findings)

R-2 (a save while rows exist and none is active stays inactive), R-3 (DELETE without `AI_KEY_SECRET` is 204), R-4 (a throwing adapter is 200 `unavailable`), R-5 (the fake answers `connected` for an unknown last word). TC-U-2942: an unknown action intent or provider returns a failed result and sends nothing (the case text says "throws"). TC-U-2922: `keyHint` slices UTF-16 units, so a key ending in an astral character shows 2 characters plus the pair.

## Not verified

The Anthropic authentication header (`x-api-key` + `anthropic-version`) is checked only against the adapter's own constants; no real provider is called in the gate (`pnpm test:ai-live` is manual).

## Gate risks seen while running

- `scripts/auth-integration.test.ts` TC-A-314 took 99 s alone and timed out at 120 s in the full unit run on this loaded machine.
- In one whole-suite E2E run (34 min, loaded machine) two non-AI tests failed: `TC-E-124 list-create-dialog-409 (light)` (timeout) and `TC-E-2726` (thesis count); both outside this slice. `final` was skipped in that run because of them.
