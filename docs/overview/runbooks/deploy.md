# Deploy runbook: production release

Production is three pieces, released together by pushing a version tag:

| Piece | Where | Defined in |
|---|---|---|
| Database (migrations) and Auth | Supabase (hosted project) | `supabase/migrations/`, `supabase/config.toml` |
| API (Fastify) | DigitalOcean App Platform service `api`, image `investhesis-api` | `apps/api/Dockerfile`, `.do/app.yaml` |
| Web (Vite SPA on nginx) | DigitalOcean App Platform service `web`, image `investhesis-web` | `apps/web/Dockerfile`, `apps/web/nginx.conf`, `.do/app.yaml` |

The browser sees one origin: `/` is the web service, `/api/*` is the API with the prefix
stripped (as the Vite dev proxy does), so there is no CORS in production.

Pipeline: `.github/workflows/deploy.yml`, triggered **only** by a tag `vX.Y.Z`. Pushes to `main`
deploy nothing.

```
tag vX.Y.Z ─► verify (tag on main, versions = tag, lint, typecheck, domain tests, build)
           ─► release [environment: production]
                1. build + push investhesis-api:vX.Y.Z and investhesis-web:vX.Y.Z to DOCR
                2. supabase db push (migrations, through the session pooler)
                3. supabase config push (Auth settings; only when SUPABASE_PUSH_CONFIG=true)
                4. App Platform deploy, pinned to the two image digests
                5. smoke test: /api/ready = 200, / = 200, /api/stocks without a token = 401
```

Migrations run **before** the new app version starts, while the old one is still serving. Every
migration must therefore work with the version already running (add columns and tables first,
drop them in a later release).

## One-time setup

### Supabase

1. Create the project (region `ap-southeast-1` Singapore, next to the app). Note the project ref
   (the `<ref>` in `https://<ref>.supabase.co`) and the database password.
2. Dashboard, Authentication: check the hosted settings match `supabase/config.toml` (sign-up
   off, email confirmation on, minimum password length 8). Configure custom SMTP before real use:
   the built-in mailer is rate-limited and meant for testing only.
3. Dashboard, Connect: copy the **Session pooler** connection string (port 5432,
   `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`).
   Do not use the direct connection (IPv6 only: neither GitHub runners nor App Platform reach it)
   or the transaction pooler (port 6543: prepared statements break).
4. Account, Access Tokens: create a token for CI.
5. **Auth config, first time by hand.** From a machine with the CLI:
   `pnpm exec supabase login`, then append the same `[remotes.production]` block the workflow
   writes (see the "Add production overrides" step) to a scratch copy of `config.toml`, and run
   `supabase config diff --remote=<ref>`. Read the whole diff. When it only changes what you
   expect, set the repository variable `SUPABASE_PUSH_CONFIG=true` so every release pushes it.

### DigitalOcean

1. Create a container registry (Container Registry, any name; the basic plan holds the two
   repositories). Its name goes in `DOCR_REGISTRY`. Enable garbage collection or prune old tags
   now and then.
2. API, Tokens: a personal access token with read/write scope for **App Platform** and
   **Container Registry** only.
3. The first tag run creates the app from `.do/app.yaml`. App Platform pulls from a DOCR in the
   same account with no extra credentials.
4. Custom domain: uncomment `domains` in `.do/app.yaml`, point DNS at App Platform, then set
   `APP_PUBLIC_URL` to `https://<domain>` (both the Supabase redirect URLs and the smoke test use
   it). Until then use the app's default `https://<app>.ondigitalocean.app` URL.

### GitHub

Settings, Environments, create `production`:

- **Deployment branches and tags:** "Selected branches and tags", add the tag rule `v*`.
- Optional: required reviewers, so each release waits for a click.

Environment **secrets**:

| Name | Value |
|---|---|
| `DIGITALOCEAN_ACCESS_TOKEN` | the DO token above |
| `SUPABASE_ACCESS_TOKEN` | the Supabase access token (Auth config push) |
| `SUPABASE_DB_URL` | session pooler URL, used by `supabase db push` |
| `DATABASE_URL` | session pooler URL the API uses (today the same as `SUPABASE_DB_URL`; a least-privilege role can replace it later) |
| `AI_KEY_SECRET` | `openssl rand -base64 32`, **kept forever**: changing or losing it makes every stored AI key unreadable. Keep a copy in a password manager. |

Environment **variables**:

| Name | Example |
|---|---|
| `SUPABASE_PROJECT_REF` | `abcdefghijklmnopqrst` |
| `SUPABASE_URL` | `https://abcdefghijklmnopqrst.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` (public, compiled into the web bundle) |
| `APP_PUBLIC_URL` | `https://investhesis-xxxxx.ondigitalocean.app` |
| `DOCR_REGISTRY` | `investhesis` |
| `SUPABASE_PUSH_CONFIG` | `true` once step 5 above is done |

The release job checks that each one is set before doing anything.

## Releasing

Follow `.claude/rules/git.md` (the owner approves every tag):

1. On `main`, the full Investhesis gate is green (it includes E2E, which CI does not run).
2. `chore(release): vX.Y.Z` sets `version` in `apps/*/package.json` and `packages/*/package.json`.
3. `git tag -a vX.Y.Z -m "..."` and `git push origin main vX.Y.Z`.
4. Watch Actions, Deploy. A tag that is not on `main`, or whose versions differ, stops in `verify`
   with nothing deployed.

## Symptoms and fixes

| Symptom | Likely cause | What to do |
|---|---|---|
| `verify` fails on "version is ..." | tag pushed before the release commit | delete the tag (`git push --delete origin vX.Y.Z`, owner's say-so), fix, tag again |
| `Check configuration` fails | a secret or variable is missing in the `production` environment | add it, re-run the job |
| `db push` fails | migration error, or the remote history has a version the repo lacks | nothing after it ran: the app is unchanged. Fix the migration in a new commit and release a new patch tag. Never edit a migration already applied. `supabase migration list --remote="$SUPABASE_DB_URL"` shows both sides |
| `db push` "IPv6 is not supported" | `SUPABASE_DB_URL` is the direct URL | use the session pooler URL |
| App deploy fails, health check | API cannot reach the database or config is invalid | App Platform, Runtime logs of `api`: a `ConfigError` names the bad variable; `/ready` 503 `db` means `DATABASE_URL` |
| Smoke test `/api/stocks` is not 401 | routing: `/api` not stripped, or the web service answers it | check `ingress` in `.do/app.yaml` |
| Sign-in emails link to localhost | Auth config not pushed | step 5 of Supabase setup, then `SUPABASE_PUSH_CONFIG=true` |

## Rollback

- **App:** App Platform, the app, Activity: pick the last good deployment, Rollback. Or
  `doctl apps list-deployments <app-id>` then `doctl apps create-deployment <app-id>` after
  restoring the previous spec. Re-running an old tag's workflow does **not** work: its `db push`
  stops because the database already has newer migrations.
- **Database:** there is no automatic down-migration. Write a new forward migration and release a
  patch tag. For data loss, restore from Supabase backups (Database, Backups; point-in-time
  recovery needs the PITR add-on).
- **Auth config:** revert the change in `config.toml` and release, or change it in the dashboard.

## Not covered yet

- E2E and the API/web Vitest suites do not run in CI (they need the full local stack); the
  local gate before tagging covers them.
- No image CVE scan (DOCR has none built in); add one (Trivy or Grype) before the release step
  if the owner wants it.
- No staging environment: a release goes straight to production.
- No Content-Security-Policy on the web (`index.html` has an inline theme script, so a CSP needs
  a hash for it).
- Third-party actions are pinned to major versions; pin them to commit SHAs for stricter supply
  chain control.
