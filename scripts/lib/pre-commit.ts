// The pre-commit check (retrospective action AI-R5, owner decision 2026-12-14): `pnpm lint` and `pnpm typecheck`
// before every commit that touches code, so a commit never needs a lint-only follow-up. Docs-only commits skip it.

/** Paths a commit may touch without running the check: docs, the Claude notes and Markdown anywhere. */
const DOCS_ONLY = [/^docs\//, /^\.claude\//, /\.md$/]

/** True when at least one staged path is not docs-only. */
export function needsCodeCheck(stagedPaths: string[]): boolean {
  return stagedPaths.some((path) => path.trim() !== '' && !DOCS_ONLY.some((re) => re.test(path)))
}

export const CHECKS = [
  ['pnpm', 'lint'],
  ['pnpm', 'typecheck'],
] as const
