/**
 * Pure parts of `pnpm test:quick` (test-speed T-006, design.md ADR-004): which E2E specs a set of changed paths
 * selects. `scripts/test-quick.mjs` does the git and file work and passes plain data in. Paths are repo-relative with
 * forward slashes.
 */

/** Path prefix → spec globs (`e2e/quick-map.json`). An entry with no globs marks code the quick check knows has no spec. */
export type QuickMap = Record<string, readonly string[]>

const TEST_ONLY = [/\.(test|spec)\.[cm]?[jt]sx?$/, /\.fixture\.[cm]?[jt]sx?$/, /^apps\/[^/]+\/test\//, /^apps\/web\/src\/test\//]
const APP_CODE = /^(apps|packages)\//
const SPEC = /^e2e\/([^/]+\.spec\.ts)$/

/** True for a test or test helper: changing it never needs an E2E spec. */
function isTestOnly(path: string): boolean {
  return TEST_ONLY.some((pattern) => pattern.test(path)) && !SPEC.test(path)
}

/**
 * The spec globs the changed paths select, and the app code (`apps/`, `packages/`) no map entry covers. The longest
 * matching prefix wins. A changed `e2e/*.spec.ts` selects itself. Docs, tests and anything else select nothing.
 */
export function resolveSpecs(changed: readonly string[], map: QuickMap): { specs: string[]; unmapped: string[] } {
  const prefixes = Object.keys(map).sort((a, b) => b.length - a.length)
  const specs = new Set<string>()
  const unmapped: string[] = []
  for (const path of changed) {
    const spec = SPEC.exec(path)
    if (spec) {
      specs.add(spec[1]!)
      continue
    }
    if (isTestOnly(path)) continue
    const prefix = prefixes.find((p) => path.startsWith(p))
    if (prefix !== undefined) for (const glob of map[prefix]!) specs.add(glob)
    else if (APP_CODE.test(path)) unmapped.push(path)
  }
  return { specs: [...specs], unmapped }
}

function globToRegExp(glob: string): RegExp {
  return new RegExp(`^${glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`)
}

/** The spec file names matched by the globs (whole names, so `vc-*` does not match `vcg-draw.spec.ts`), sorted. */
export function expandSpecs(globs: readonly string[], files: readonly string[]): string[] {
  const patterns = globs.map(globToRegExp)
  return files.filter((file) => patterns.some((p) => p.test(file))).sort()
}

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)['"](\.{1,2}\/[^'"]+)['"]/gm

/** The repo-relative files a module imports by relative path (packages are left out). */
export function importsOf(file: string, source: string): string[] {
  const dir = file.split('/').slice(0, -1)
  return [...source.matchAll(IMPORT)].map((m) => {
    const parts = [...dir]
    for (const part of m[1]!.split('/')) {
      if (part === '..') parts.pop()
      else if (part !== '.') parts.push(part)
    }
    return parts.join('/')
  })
}

/**
 * The spec file names that import any of the changed files, directly or through other helpers. `imports` maps each
 * e2e file to the repo-relative files it imports.
 */
export function specsImporting(changed: readonly string[], imports: Readonly<Record<string, readonly string[]>>): string[] {
  const reached = new Set(changed)
  let grew = true
  while (grew) {
    grew = false
    for (const [file, deps] of Object.entries(imports)) {
      if (!reached.has(file) && deps.some((dep) => reached.has(dep))) {
        reached.add(file)
        grew = true
      }
    }
  }
  return [...reached].flatMap((file) => SPEC.exec(file)?.[1] ?? []).sort()
}

/**
 * Race finder (retrospective action AI-R6, owner decision 2026-12-14): test:quick repeats the selected E2E specs and the
 * changed unit test files, so a test that passes only sometimes shows before the full gate. `TEST_QUICK_REPEAT` sets the
 * count (1 turns the repeat off); anything but a plain positive integer is the default.
 */
export const DEFAULT_REPEAT = 3

export function repeatCount(value: string | undefined): number {
  return value !== undefined && /^[1-9]\d*$/.test(value.trim()) ? Number(value.trim()) : DEFAULT_REPEAT
}

/** The changed Vitest files of one package (`dir` ends with a slash), as paths inside the package. */
export function changedTestFiles(changed: readonly string[], dir: string): string[] {
  return changed.filter((p) => p.startsWith(dir) && /\.test\.tsx?$/.test(p)).map((p) => p.slice(dir.length))
}

/**
 * The ref test:quick compares against (CASH-R5). With no argument the ref is `main`, but on a clean `main` that is
 * HEAD itself, so `git diff main...HEAD` is empty and a committed task selected nothing ("nothing to test"). Then the
 * last commit is the change under test. An explicit ref is used as given.
 */
export function chooseRef(arg: string | undefined, mainSha: string | null, headSha: string | null): { ref: string; note: string | null } {
  if (arg !== undefined) return { ref: arg, note: null }
  if (mainSha !== null && mainSha === headSha) {
    return { ref: 'HEAD~1', note: 'HEAD is main, so the last commit is compared (pass the commit before your task as ref to cover more)' }
  }
  return { ref: 'main', note: null }
}
