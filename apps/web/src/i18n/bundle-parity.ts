/** Checks that a Thai catalogue set matches the English one (NFR-003). Returns one problem per line. */

type Bundle = Record<string, Record<string, unknown>>

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/

function leaves(value: unknown, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  if (typeof value === 'string') {
    out.set(prefix, value)
    return out
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      for (const [path, text] of leaves(child, prefix ? `${prefix}.${key}` : key)) out.set(path, text)
    }
  }
  return out
}

const baseKey = (path: string) => path.replace(PLURAL_SUFFIX, '')
const variables = (text: string) =>
  [...new Set([...text.matchAll(/\{\{\s*([^},\s]+)[^}]*\}\}/g)].map((m) => m[1]))].sort()

function byBase(map: Map<string, string>): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const path of map.keys()) {
    const base = baseKey(path)
    out.set(base, [...(out.get(base) ?? []), path])
  }
  return out
}

export function checkParity(en: Bundle, th: Bundle): string[] {
  const problems: string[] = []
  for (const ns of new Set([...Object.keys(en), ...Object.keys(th)])) {
    if (!(ns in en)) problems.push(`${ns}: namespace missing in en`)
    else if (!(ns in th)) problems.push(`${ns}: namespace missing in th`)
  }
  for (const ns of Object.keys(en)) {
    if (!(ns in th)) continue
    const enLeaves = leaves(en[ns])
    const thLeaves = leaves(th[ns])
    const enBases = byBase(enLeaves)
    const thBases = byBase(thLeaves)
    for (const base of enBases.keys()) {
      if (!thBases.has(base)) problems.push(`${ns}:${base} missing in th`)
    }
    for (const base of thBases.keys()) {
      if (!enBases.has(base)) problems.push(`${ns}:${base} extra in th`)
    }
    for (const [path, text] of thLeaves) {
      if (text.trim() === '') problems.push(`${ns}:${path} is empty in th`)
    }
    for (const [path, text] of enLeaves) {
      if (text.trim() === '') problems.push(`${ns}:${path} is empty in en`)
    }
    for (const [base, enPaths] of enBases) {
      const thPaths = thBases.get(base)
      if (!thPaths) continue
      const want = variables(enPaths.map((p) => enLeaves.get(p) ?? '').join(' '))
      for (const path of thPaths) {
        const have = variables(thLeaves.get(path) ?? '')
        // Thai has one plural form; `count` may be absent from a form only if en's other forms use it.
        if (want.join() !== have.join()) problems.push(`${ns}:${path} variables differ (en {{${want}}}, th {{${have}}})`)
      }
    }
  }
  return problems
}
