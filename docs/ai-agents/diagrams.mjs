// Renders the three diagrams with the archify skill, once per language, from the texts in locales/*.json.
// Run: node docs/ai-agents/diagrams.mjs   (then node docs/ai-agents/build.mjs)
// Needs the archify skill: ARCHIFY=<its folder>, default ~/.claude/skills/archify. The rendered HTML is
// committed, so only a change to a diagram needs this step.
// Structure (ids, lanes, columns, routes) is here; every visible text is in the locale files.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ARCHIFY = process.env.ARCHIFY ?? join(homedir(), '.claude/skills/archify')
const LANGS = ['th', 'en']

const node = (id, lane, col, type, width) => ({ id, lane, col, type, ...(width ? { width } : {}) })
const edge = (id, from, to, more = {}) => ({ id, from, to, ...more })

const DIAGRAMS = {
  main: {
    type: 'workflow',
    lanes: ['owner', 'improve', 'control', 'eng', 'test'],
    mainPath: ['idea', 'planner', 'orch', 'be', 'ta', 'gate', 'review'],
    nodes: [
      node('idea', 'owner', 0, 'external'),
      node('review', 'owner', 5, 'external', 150),
      node('improver', 'improve', 3, 'messagebus', 130),
      node('planner', 'control', 1, 'backend', 130),
      node('orch', 'control', 2, 'backend', 120),
      node('gate', 'control', 5, 'security', 130),
      node('be', 'eng', 3, 'backend', 196),
      node('fe', 'eng', 4, 'frontend', 160),
      node('td', 'test', 3, 'database', 176),
      node('ta', 'test', 4, 'database', 200),
    ],
    edges: [
      edge('e-idea', 'idea', 'planner'),
      edge('e-plan', 'planner', 'orch', { variant: 'emphasis' }),
      edge('e-be', 'orch', 'be'),
      edge('e-fe', 'orch', 'fe'),
      edge('e-td', 'orch', 'td'),
      edge('e-be-ta', 'be', 'ta'),
      edge('e-fe-ta', 'fe', 'ta'),
      edge('e-td-ta', 'td', 'ta'),
      edge('e-gate', 'ta', 'gate', { variant: 'emphasis' }),
      edge('e-review', 'gate', 'review', { variant: 'emphasis' }),
      edge('e-accept', 'review', 'improver'),
      edge('e-loop', 'improver', 'planner', { variant: 'dashed', role: 'return' }),
    ],
  },
  loop: {
    type: 'workflow',
    lanes: ['work', 'owner', 'improver'],
    mainPath: ['friction', 'gate', 'retro', 'decide', 'apply', 'next', 'review'],
    nodes: [
      node('friction', 'work', 0, 'backend', 120),
      node('gate', 'work', 1, 'security', 120),
      node('retro', 'work', 2, 'database', 136),
      node('devtask', 'work', 4, 'backend', 150),
      node('next', 'work', 5, 'frontend', 120),
      node('decide', 'owner', 3, 'external', 124),
      node('rejected', 'owner', 4, 'external'),
      node('apply', 'improver', 4, 'messagebus', 150),
      node('review', 'improver', 5, 'messagebus', 124),
    ],
    edges: [
      edge('e1', 'friction', 'gate'),
      edge('e2', 'gate', 'retro'),
      edge('e3', 'retro', 'decide', { variant: 'emphasis' }),
      edge('e4', 'decide', 'apply', { variant: 'emphasis' }),
      edge('e5', 'decide', 'rejected', { role: 'branch' }),
      edge('e6', 'decide', 'devtask', { role: 'branch' }),
      edge('e7', 'apply', 'next'),
      edge('e8', 'devtask', 'next'),
      edge('e9', 'next', 'review'),
      edge('e10', 'review', 'decide', {
        variant: 'dashed',
        role: 'return',
        route: 'bottom-channel',
        fromSide: 'bottom',
        toSide: 'bottom',
      }),
    ],
  },
  states: {
    type: 'lifecycle',
    lanes: ['main', 'side'],
    nodes: [
      { id: 'backlog', type: 'start', lane: 'main', col: 0, step: '01' },
      { id: 'doing', type: 'active', lane: 'main', col: 1, step: '02' },
      { id: 'test', type: 'decision', lane: 'main', col: 2, step: '03' },
      { id: 'review', type: 'waiting', lane: 'main', col: 3, step: '04' },
      { id: 'done', type: 'success', lane: 'main', col: 4, step: '05' },
      { id: 'blocked', type: 'failure', lane: 'side', col: 0 },
    ],
    edges: [
      edge('t-block', 'doing', 'blocked', { variant: 'security', fromSide: 'bottom', toSide: 'left', labelDx: -24 }),
      edge('t-unblock', 'blocked', 'doing', { variant: 'emphasis' }),
      edge('t-reject', 'review', 'doing', { variant: 'dashed', route: 'top-channel', fromSide: 'top', toSide: 'top' }),
    ],
  },
}

function spec(name, lang, text) {
  const d = DIAGRAMS[name]
  const t = text[name]
  const lanes = d.lanes.map((id) => ({ id, label: t.lanes[id] }))
  const nodes = d.nodes.map((n) => {
    const [label, sublabel] = t.nodes[n.id]
    return { ...n, label, ...(sublabel ? { sublabel } : {}) }
  })
  const edges = d.edges.map((e) => (t.edges[e.id] ? { ...e, label: t.edges[e.id] } : e))
  // archify's own viewer texts exist in English and Chinese only: Thai omits the locale and gets English.
  const meta = { title: t.title, ...(lang === 'en' ? { locale: 'en' } : {}), quality_profile: 'showcase' }
  return d.type === 'lifecycle'
    ? { schema_version: 1, diagram_type: 'lifecycle', meta, lanes, states: nodes, transitions: edges }
    : { schema_version: 2, diagram_type: 'workflow', meta, lanes, mainPath: d.mainPath, nodes, edges }
}

mkdirSync(join(HERE, 'diagrams/src'), { recursive: true })
let failed = false
for (const lang of LANGS) {
  const text = JSON.parse(readFileSync(join(HERE, `locales/${lang}.json`), 'utf8')).diagrams
  for (const name of Object.keys(DIAGRAMS)) {
    const src = join(HERE, `diagrams/src/${name}.${lang}.json`)
    const out = join(HERE, `diagrams/${name}.${lang}.html`)
    writeFileSync(src, JSON.stringify(spec(name, lang, text), null, 2) + '\n')
    try {
      execFileSync('node', [join(ARCHIFY, 'bin/archify.mjs'), 'deliver', DIAGRAMS[name].type, src, out, '--quality', 'showcase', '--json'], {
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      console.log(`ok   ${name}.${lang}.html`)
    } catch (error) {
      failed = true
      const receipt = String(error.stdout ?? '')
      let message = receipt
      try {
        message = JSON.parse(receipt).error
      } catch {}
      console.error(`FAIL ${name}.${lang}\n${message}`)
    }
  }
}
process.exit(failed ? 1 : 0)
