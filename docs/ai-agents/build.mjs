// Builds index.html in this folder: one page, Thai and English, with a language switch.
// Run: node docs/ai-agents/build.mjs
// Every visible text is in locales/th.json and locales/en.json (same keys in both; the build fails when
// they differ). This file holds only the page structure and the styles. The diagrams are rendered by
// diagrams.mjs into diagrams/ and shown here in frames.
// No dependency and no outside URL. Text marks in the catalogues: `code` and **bold**.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const LANGS = ['th', 'en']
const LANG_NAMES = { th: 'ไทย', en: 'English' }
const STORAGE_KEY = 'investhesis.docs.language'
const locales = Object.fromEntries(LANGS.map((lang) => [lang, JSON.parse(readFileSync(join(HERE, `locales/${lang}.json`), 'utf8'))]))

// The two catalogues must have the same shape: same keys, same list lengths.
function shapeProblems(a, b, path = '') {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return [`${path}: lists differ`]
    return a.flatMap((x, i) => shapeProblems(x, b[i], `${path}[${i}]`))
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    return [...keys].flatMap((k) => (k in a && k in b ? shapeProblems(a[k], b[k], `${path}.${k}`) : [`${path}.${k}: only in one language`]))
  }
  return typeof a === typeof b ? [] : [`${path}: ${typeof a} against ${typeof b}`]
}
const problems = shapeProblems(locales.th, locales.en)
if (problems.length) {
  console.error(`locales/th.json and locales/en.json differ:\n${problems.join('\n')}`)
  process.exit(1)
}

// ---------------------------------------------------------------- rendering

const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function page(lang) {
  const {
    title, lead, sourceNote, nav, layers, principles, sequence, phases, taskKinds, taskSteps, blockerNote,
    ownerCommands, suite, gateSteps, ownerAnswers, release, featureFiles, featureFilesNote, altIntro, altPhases,
    F, useLabel, groups, skills, countNote, loopGoal, loopBranches, retroRules, statuses, idNote,
    applySteps, reviewIntro, reviewParts, loopRules, loopStatus, gapsIntro, gaps, H, diagrams, updated,
  } = locales[lang]
  const f = (x) =>
    esc(x)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  const p = (x, cls) => `<p${cls ? ` class="${cls}"` : ''}>${f(x)}</p>`
  const ul = (items) => `<ul>${items.map((i) => `<li>${f(i)}</li>`).join('')}</ul>`
  const ol = (items) => `<ol>${items.map((i) => `<li>${f(i)}</li>`).join('')}</ol>`
  const table = (heads, rows) =>
    `<div class="scroll"><table><thead><tr>${heads.map((h) => `<th scope="col">${f(h)}</th>`).join('')}</tr></thead><tbody>${rows
      .map((r) => `<tr>${r.map((c) => `<td>${f(c)}</td>`).join('')}</tr>`)
      .join('')}</tbody></table></div>`
  const diagram = (name) =>
    `<figure class="diagram"><iframe src="diagrams/${name}.${lang}.html" title="${esc(diagrams[name].title)}" loading="lazy"></iframe><figcaption>${f(diagrams.note)} <a href="diagrams/${name}.${lang}.html">${f(diagrams.open)}</a></figcaption></figure>`

  const skillCard = (k) => {
    const rows = ['when', 'input', 'does', 'output', 'next', 'here']
      .filter((key) => k[key])
      .map((key) => `<dt>${f(F[key])}</dt><dd>${f(k[key])}</dd>`)
      .join('')
    return `<article class="card" id="${lang}-skill-${k.name}"><header><h4><code>${k.name}</code></h4><span class="badge ${k.use}">${f(useLabel[k.use])}</span></header><p class="one">${f(k.one)}</p><dl>${rows}</dl></article>`
  }
  const groupName = (g) => groups.find(([id]) => id === g)[1]

  const body = `
<section id="${lang}-overview">
<h2>${f(nav[0][1])}</h2>
<h3>${f(H.onePage)}</h3>
${diagram('main')}
${p(H.onePageNote, 'note')}
<h3>${f(H.layers)}</h3>
${table([H.layer, H.where, H.role], layers)}
<h3>${f(H.principles)}</h3>
${ul(principles)}
</section>

<section id="${lang}-workflow">
<h2>${f(nav[1][1])}</h2>
<h3>${f(H.sequence)}</h3>
${table(['#', H.from, H.to, H.what, H.ownerSays], sequence.map((r, i) => [String(i + 1), ...r]))}

<h3>${f(H.step1)} <span class="by"><code>solution-planner</code></span></h3>
${p(H.step1Note)}
${table([H.phase, H.does, H.file, H.key], phases)}
<h4>${f(H.taskKinds)}</h4>
${ul(taskKinds)}

<h3>${f(H.step2)} <span class="by"><code>orchestrator</code></span></h3>
${p(H.step2Note)}
<h4>${f(H.states)}</h4>
${diagram('states')}
<h4>${f(H.inTask)}</h4>
${ol(taskSteps)}
${p(blockerNote, 'callout')}
<h4>${f(H.commands)}</h4>
<p class="chips">${ownerCommands.map((c) => `<code>${esc(c)}</code>`).join(' ')}</p>

<h3>${f(H.step3)}</h3>
${p(H.step3Note)}
${ol(gateSteps)}
<h4>${f(H.suite)}</h4>
${table(['#', H.command, H.needs], suite)}
<h4>${f(H.ownerAnswers)}</h4>
${ul(ownerAnswers)}

<h3>${f(H.step4)}</h3>
${p(release)}

<h3>${f(H.files)}</h3>
<p><code>docs/features/&lt;feature&gt;/v&lt;version&gt;/</code></p>
${table([H.fileCol, H.writtenBy], featureFiles.map(([a, b]) => [`\`${a}\``, b]))}
${p(featureFilesNote)}

<h3>${f(H.alt)}</h3>
${p(altIntro)}
${table([H.phase, H.skill], altPhases)}
</section>

<section id="${lang}-skills">
<h2>${f(nav[2][1])}</h2>
<h3>${f(H.summary)}</h3>
${table(
  [H.group, H.skill, H.oneLine, H.inPlans, H.status],
  skills.map((k) => [groupName(k.group), `\`${k.name}\``, k.one, k.count, useLabel[k.use]]),
)}
${p(countNote, 'note')}
${groups
  .map(
    ([id, name]) =>
      `<h3>${f(name)}</h3><div class="cards">${skills
        .filter((k) => k.group === id)
        .map(skillCard)
        .join('')}</div>`,
  )
  .join('\n')}
</section>

<section id="${lang}-loop">
<h2>${f(nav[3][1])}</h2>
${p(loopGoal)}
${diagram('loop')}
<h4>${f(H.branches)}</h4>
${ul(loopBranches)}
<h3>${f(H.retro)}</h3>
${ul(retroRules)}
<h3>${f(H.table)}</h3>
${p(idNote)}
${table([H.status, H.meaning], statuses)}
<h3>${f(H.apply)}</h3>
${p(H.applyNote)}
${ol(applySteps)}
<h3>${f(H.review)}</h3>
${p(reviewIntro)}
${table([H.part, H.answers], reviewParts)}
<h3>${f(H.loopRules)}</h3>
${ol(loopRules)}
<h3>${f(H.loopStatus)}</h3>
${ul(loopStatus)}
</section>

<section id="${lang}-gaps">
<h2>${f(nav[4][1])}</h2>
${p(gapsIntro)}
${table(['#', H.fileCol, H.found, H.effect], gaps.map((g, i) => [String(i + 1), ...g]))}
</section>`

  return `<div class="locale" data-lang="${lang}" lang="${lang}" data-title="${esc(title)}"${lang === LANGS[0] ? '' : ' hidden'}>
<header class="top"><h1>${f(title)}</h1>${p(lead, 'lead')}</header>
<div class="layout">
<nav aria-label="${esc(H.contents)}"><ul>${nav.map(([id, t]) => `<li><a href="#${lang}-${id}">${f(t)}</a></li>`).join('')}</ul></nav>
<main>
${p(sourceNote, 'callout')}
${body}
<footer>${esc(H.updated)} ${updated} · <code>docs/ai-agents/locales/${lang}.json</code></footer>
</main>
</div>
</div>`
}

// The switch: ?lang=, then the saved choice, then the browser's languages, then the first language.
// It shows one block, sets <html lang> and the tab title, and keeps the reader on the same section.
const SWITCH = `
(() => {
  const langs = ${JSON.stringify(LANGS)}
  const key = ${JSON.stringify(STORAGE_KEY)}
  const blocks = [...document.querySelectorAll('.locale')]
  const buttons = [...document.querySelectorAll('[data-set-lang]')]
  const read = () => { try { return localStorage.getItem(key) } catch { return null } }
  const save = (lang) => { try { localStorage.setItem(key, lang) } catch {} }
  const fromBrowser = () => {
    for (const tag of navigator.languages || []) {
      const base = tag.toLowerCase().split('-')[0]
      if (langs.includes(base)) return base
    }
    return null
  }
  const show = (lang) => {
    for (const block of blocks) block.hidden = block.dataset.lang !== lang
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.setLang === lang))
    document.documentElement.lang = lang
    document.title = blocks.find((block) => !block.hidden).dataset.title
  }
  const asked = new URLSearchParams(location.search).get('lang')
  const hashLang = langs.find((lang) => location.hash.startsWith('#' + lang + '-'))
  show([asked, hashLang, read(), fromBrowser()].find((lang) => langs.includes(lang)) || langs[0])
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const lang = button.dataset.setLang
      const from = document.documentElement.lang
      if (lang === from) return
      // The section nearest the top of the screen, so the switch lands on the same section.
      const sections = [...document.querySelectorAll('.locale:not([hidden]) section')]
      const current = sections.filter((section) => section.getBoundingClientRect().top <= 80).pop()
      show(lang)
      save(lang)
      if (current) {
        const id = lang + current.id.slice(from.length)
        document.getElementById(id)?.scrollIntoView({ behavior: 'instant' })
        history.replaceState(null, '', '#' + id)
      } else {
        history.replaceState(null, '', location.pathname)
      }
    })
  }
})()
`

const CSS = `
:root{color-scheme:light dark;--bg:#fbfbf9;--fg:#1c1f1d;--muted:#5b625e;--line:#d9ddd8;--card:#fff;--code:#eef1ed;--accent:#1f6b4a;--accent-bg:#e4f1ea;--warn-bg:#fbf1d9;--warn:#7a5200;--idle-bg:#ecedeb}
@media (prefers-color-scheme:dark){:root{--bg:#141716;--fg:#e8ebe8;--muted:#a3aba6;--line:#333a36;--card:#1c201e;--code:#262c29;--accent:#7fd0a6;--accent-bg:#1d3329;--warn-bg:#3a2f12;--warn:#f0cc7a;--idle-bg:#272c29}}
*{box-sizing:border-box}
[hidden]{display:none!important}
html{scroll-behavior:smooth;scroll-padding-top:1rem}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
body{position:relative;margin:0;background:var(--bg);color:var(--fg);font:16px/1.65 system-ui,-apple-system,"Segoe UI","Noto Sans Thai","Thonburi",sans-serif}
:lang(th){line-height:1.8}
code{font:0.875em ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--code);padding:.1em .35em;border-radius:4px;overflow-wrap:anywhere}
a{color:var(--accent)}
a:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:4px}
.langbar{position:fixed;z-index:10;top:1rem;inset-inline-end:clamp(1rem,4vw,3rem);display:inline-flex;gap:2px;padding:3px;border:1px solid var(--line);border-radius:999px;background:var(--card)}
.langbar button{font:inherit;font-weight:600;font-size:.9rem;line-height:1.6;color:var(--fg);background:none;border:0;border-radius:999px;padding:.2rem .9rem;cursor:pointer}
.langbar button[aria-pressed=true]{background:var(--accent);color:var(--bg)}
.langbar button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.top{padding:2rem clamp(1rem,4vw,3rem) 1rem;border-bottom:1px solid var(--line)}
h1{margin:0 0 .25rem;padding-inline-end:11rem;font-size:clamp(1.4rem,3vw,2rem);line-height:1.3}
@media (max-width:640px){.top{padding-top:4.5rem}h1{padding-inline-end:0}}
.lead{margin:0;color:var(--muted);max-width:70ch}
.layout{display:grid;grid-template-columns:minmax(0,1fr);gap:0 2rem;padding:0 clamp(1rem,4vw,3rem) 3rem;max-width:1280px;margin:0 auto}
nav ul{list-style:none;display:flex;flex-wrap:wrap;gap:.25rem 1rem;margin:1rem 0 0;padding:0}
nav a{text-decoration:none;font-weight:600}
@media (min-width:1000px){.layout{grid-template-columns:13rem minmax(0,1fr)}nav{position:sticky;top:1rem;align-self:start}nav ul{flex-direction:column;gap:.5rem;margin-top:1.5rem}}
main{min-width:0}
h2{margin:3rem 0 .5rem;padding-top:1rem;border-top:2px solid var(--line);font-size:1.5rem}
main>section:first-of-type h2{border-top:0;margin-top:1.5rem}
h3{margin:2rem 0 .5rem;font-size:1.15rem}
h4{margin:1.25rem 0 .4rem;font-size:1rem}
.by{font-weight:400;font-size:.9em}
p,ul,ol{margin:.5rem 0}
li{margin:.3rem 0}
.note{color:var(--muted);font-size:.9rem}
.callout{background:var(--warn-bg);color:var(--fg);border-left:4px solid var(--warn);padding:.6rem .9rem;border-radius:0 6px 6px 0;margin:1rem 0}
.scroll{overflow-x:auto;margin:.75rem 0}
table{border-collapse:collapse;width:100%;min-width:34rem;font-size:.925rem}
td code{overflow-wrap:normal}
th,td{text-align:start;vertical-align:top;padding:.5rem .65rem;border-bottom:1px solid var(--line)}
th{font-size:.8rem;color:var(--muted);white-space:nowrap}
.diagram{margin:1rem 0}
.diagram iframe{display:block;width:100%;height:min(46rem,82vh);border:1px solid var(--line);border-radius:10px;background:var(--card)}
.diagram figcaption{color:var(--muted);font-size:.85rem;margin-top:.4rem}
.chips{display:flex;flex-wrap:wrap;gap:.4rem}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,22rem),1fr));gap:1rem;margin:.75rem 0}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:1rem}
.card header{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:space-between;align-items:center}
.card h4{margin:0;font-size:1rem}
.card .one{color:var(--muted);margin:.4rem 0 .6rem}
.badge{font-size:.72rem;font-weight:600;padding:.15rem .6rem;border-radius:999px;white-space:nowrap;border:1px solid transparent}
.badge.core{background:var(--accent-bg);color:var(--accent);border-color:var(--accent)}
.badge.task{background:var(--accent-bg);color:var(--accent)}
.badge.side{background:var(--warn-bg);color:var(--warn)}
.badge.idle{background:var(--idle-bg);color:var(--muted)}
dl{margin:0;font-size:.9rem}
dt{font-weight:600;font-size:.78rem;color:var(--muted);margin-top:.5rem}
dd{margin:0}
footer{margin-top:3rem;padding-top:1rem;border-top:1px solid var(--line);color:var(--muted);font-size:.85rem}
@media print{nav,.langbar{display:none}.layout{display:block}.card,.diagram{break-inside:avoid}}
`

const html = `<!doctype html>
<html lang="${LANGS[0]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(locales[LANGS[0]].title)}</title>
<style>${CSS}</style>
</head>
<body>
<div class="langbar" role="group" aria-label="${LANGS.map((lang) => esc(locales[lang].H.language)).join(' / ')}">
${LANGS.map((lang, i) => `<button type="button" data-set-lang="${lang}" lang="${lang}" aria-pressed="${i === 0}">${LANG_NAMES[lang]}</button>`).join('')}
</div>
${LANGS.map(page).join('\n')}
<script>${SWITCH}</script>
</body>
</html>
`

writeFileSync(join(HERE, 'index.html'), html)
console.log('wrote index.html')
