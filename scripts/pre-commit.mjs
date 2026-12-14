// Run by scripts/git-hooks/pre-commit (core.hooksPath, set by the root `prepare` script). Skip once with
// `git commit --no-verify`.
import { spawnSync } from 'node:child_process'
import { CHECKS, needsCodeCheck } from './lib/pre-commit.ts'

const staged = spawnSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMRD'], { encoding: 'utf8' })
if (staged.status !== 0) process.exit(staged.status ?? 1)
if (!needsCodeCheck(staged.stdout.split('\n'))) process.exit(0)

for (const [cmd, ...args] of CHECKS) {
  const run = spawnSync(cmd, args, { stdio: 'inherit' })
  if (run.status !== 0) {
    console.error(`\npre-commit: \`${cmd} ${args.join(' ')}\` failed; fix it, or skip once with git commit --no-verify`)
    process.exit(run.status ?? 1)
  }
}
