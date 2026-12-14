---
version: 1.1
status: approved
date: 2026-12-14
requires: dev-plan.md
---

# Test cases: AI Providers v1.1 (zero-setup dev secret)

## SUT

- **In:** `scripts/lib/dev-secret.ts` (`isValidSecret`, `readSecret`, `secretFileText`, `planDevSecret`),
  `scripts/ai-dev-secret.mjs` (`run`), the `apps/api` `dev` script and its env-file order,
  `apps/api/src/config/startup-warnings.ts`, the git-ignore of `apps/api/.env.dev-secrets`.
- **Out (covered by v1.0, must stay green):** the AI routes, the seal in `lib/secret-box.ts`, the
  Settings › AI page. The `ai-*` E2E specs run through `scripts/e2e-servers.mjs`, which passes its
  own `AI_KEY_SECRET`, so they prove the generator stays out of the way ([NFR-103](requirements.md#nfr-103)).
- **Mock needed:** none. Tests use a temp folder, a fake `randomBytes` and a fake logger; no network.

## Decision table: where the secret comes from ([FR-103](requirements.md#fr-103))

| Shell | `apps/api/.env` | root `.env` | secret file | Result | Case |
|---|---|---|---|---|---|
| set | any | any | any | use shell, no file | TC-U-3001, TC-A-3012 |
| unset | set | any | any | use `apps/api/.env`, no file | TC-U-3002, TC-A-3015 |
| unset | unset | set | any | use root `.env`, no file | TC-U-3002 |
| unset | empty / commented | empty | missing | create | TC-U-3003, TC-A-3010 |
| unset | unset | unset | valid | keep, bytes unchanged | TC-U-3004, TC-A-3010 |
| unset | unset | unset | invalid | report, file untouched | TC-U-3005, TC-A-3015 |
| unset | unset | unset | missing, then two starts race | one secret kept | TC-A-3011 |

## Cases

| ID | Level | Scenario | Input | Expected | Preconditions |
|---|---|---|---|---|---|
| TC-U-3000 | Unit | Secret rule agrees with the API (boundaries 31/32/33 bytes, padding, alphabet, space) | fixture table | `isValidSecret` and `loadConfig` accept the same values | none |
| TC-U-3001 | Unit | Shell wins | valid shell value | `use-shell` | none |
| TC-U-3002 | Unit | A `.env` value wins | value in `apps/api/.env`, or only root `.env` | `use-env-file` naming that file | none |
| TC-U-3003 | Unit | Empty or commented value is unset | `AI_KEY_SECRET=` plus a `#` line | `create` | none |
| TC-U-3004 | Unit | Valid file kept | file from `secretFileText` | `keep` | none |
| TC-U-3005 | Unit | Invalid file reported (empty, `abc`, 16 bytes) | three texts | `invalid`, names the file, says saved keys become unreadable | none |
| TC-U-3006 | Unit | No message holds a secret (NFR-101) | sentinel in every source | no 8-character slice in any message | none |
| TC-U-3007 | Unit | File text round-trips, starts with comments | 32 bytes of 7 | same base64, valid | none |
| TC-A-3010 | API | File made once with mode 0600, kept on restart, no `.tmp` left | two `run()` calls | first `create`, second `keep`, bytes unchanged | temp root |
| TC-A-3011 | API | Race: file appears before the link | `randomBytes` writes the file first | `keep`, first secret survives, no `.tmp` | temp root |
| TC-A-3012 | API | E2E servers' environment makes no file | `AI_KEY_SECRET` in env, source of `e2e-servers.mjs` passes it | `use-shell`, no file | temp root |
| TC-A-3013 | API | Node's order for the dev command's flags | flags read from `apps/api/package.json`, files A/B/C, then env D | C, B, A, D as sources are removed | temp folder |
| TC-A-3014 | API | The generated file is git-ignored | `git check-ignore` | exit 0 | repo |
| TC-A-3015 | API | `.env` value makes no file; invalid file untouched and one log line | temp roots | `use-env-file`, no file; `invalid`, bytes unchanged, one line | temp root |
| TC-A-3016 | API | Failed write (no `apps/api`) is reported, never throws, no value logged | missing folder | `failed`, log without secret | temp root |
| TC-A-3017 | API | Generator first in `dev`, absent from `start` | `apps/api/package.json` | dev contains it before `node --watch`; start has no env-file | repo |
| TC-U-3020 | Unit | Warning without a secret outside production | `development`, `test` | one `AI_KEY_SECRET is not set` entry | none |
| TC-U-3021 | Unit | No warning with a secret, or in production | secret set; production | none | none |
| TC-U-3022 | Unit | Mock-auth warning keeps text and fields | `authMode: mock` | v1.0 text, `{ userId }` | none |
| TC-U-3023 | Unit | Warnings hold no secret | sentinel buffer | no base64 or hex in the JSON | none |

## Regression set (no new id)

The v1.0 `ai-*` E2E specs and `scripts/ai-connections-integration.test.ts` run unchanged in the full
gate through the E2E servers ([NFR-103](requirements.md#nfr-103)). The gate must leave no
`apps/api/.env.dev-secrets` that was not there before, and a clean `git status`.

## Error guessing

- **Read-only folder:** TC-A-3016 (a failed write is one line, exit 0, the dev command still starts).
- **File deleted while keys are saved:** the API answers 500 `ai_key_unreadable` and the page says
  "Enter the key again" (v1.0 `ai-connections.cases`); not re-tested here, since nothing in v1.1 changes it.
- **Leftover `.tmp`:** TC-A-3010 and TC-A-3011 assert none is left. A crash between write and link
  leaves a pid-named temp file that is never read (it is not `.env.dev-secrets`).
- **Windows without POSIX modes:** the mode assertion of TC-A-3010 is skipped on `win32`; the
  script catches the `chmod` failure.
- **Not automated:** the start-up time of NFR-102 (measured by hand, median of 10 runs, recorded in
  the test report: it is machine-bound, so a wall-clock test would be flaky).

## Coverage of the non-functional requirements

| NFR | Cases |
|---|---|
| [NFR-101](requirements.md#nfr-101) | TC-U-3006, TC-U-3023, TC-A-3010 (mode, no leftover), TC-A-3014, TC-A-3016 |
| [NFR-102](requirements.md#nfr-102) | measured once, in the test report |
| [NFR-103](requirements.md#nfr-103) | TC-A-3012, the regression set |
| [NFR-104](requirements.md#nfr-104) | the script is plain Node, no `openssl`; TC-A-3010 and TC-A-3011 run on any platform |
