/**
 * What changed between two `GET /exports/backup.json` snapshots of one user (test-speed T-001, the coupling audit).
 * Returns one path per change, such as `settings.usdThbRate`, `stocks[id=s1].themes` or `theses[id=t1]` (an entry
 * added or removed). Arrays of objects with an `id` (or `chainId`) are matched by it, so order alone is not a change;
 * other arrays are compared whole. `exportedAt` is ignored, and so is an `updatedAt` that moved on an object whose
 * other fields are the same (the API touches it on a write that changes nothing); when other fields changed, they are
 * reported and `updatedAt` is left out as noise.
 */
export function backupDiff(before: unknown, after: unknown): string[] {
  const out: string[] = []
  diff(before, after, '', out, true)
  return out
}

const IGNORED_TOP = new Set(['exportedAt'])
const TOUCHED = 'updatedAt'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

function keyOf(item: unknown): string | null {
  if (!isObj(item)) return null
  for (const k of ['id', 'chainId']) {
    const v = item[k]
    if (typeof v === 'string' || typeof v === 'number') return `${k}=${v}`
  }
  return null
}

function keyed(items: unknown[]): Map<string, unknown> | null {
  const map = new Map<string, unknown>()
  for (const item of items) {
    const key = keyOf(item)
    if (key === null || map.has(key)) return null
    map.set(key, item)
  }
  return map
}

const join = (path: string, key: string) => (path === '' ? key : `${path}.${key}`)

function diff(a: unknown, b: unknown, path: string, out: string[], top = false): void {
  if (Array.isArray(a) && Array.isArray(b)) {
    const ka = keyed(a)
    const kb = keyed(b)
    if (ka && kb && (a.length > 0 || b.length > 0)) {
      for (const [k, item] of ka) {
        if (!kb.has(k)) out.push(`${path}[${k}]`)
        else diff(item, kb.get(k), `${path}[${k}]`, out)
      }
      for (const k of kb.keys()) if (!ka.has(k)) out.push(`${path}[${k}]`)
      return
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push(path)
    return
  }
  if (isObj(a) && isObj(b)) {
    const found: string[] = []
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])]
    for (const key of keys) {
      if (top && IGNORED_TOP.has(key)) continue
      if (!(key in a) || !(key in b)) found.push(join(path, key))
      else diff(a[key], b[key], join(path, key), found)
    }
    const touched = join(path, TOUCHED)
    out.push(...found.filter((p) => p !== touched))
    return
  }
  if (a !== b) out.push(path)
}
