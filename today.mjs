// Päivän yhteenveto useasta git-repostosta (lista: repos.json).
// Käyttö: node today.mjs [YYYY-MM-DD] [--diary]
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const writeDiary = args.includes('--diary')
const saveJson   = args.includes('--save')
const date = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? new Date().toLocaleDateString('sv-SE')
const { repos } = JSON.parse(readFileSync(join(here, 'repos.json'), 'utf8'))

const lines = (s) => (s ? s.split('\n') : [])
const since = `${date} 00:00`
const until = `${date} 23:59:59`
const EMPTY_TREE = '4b825dc642cb6eb9a413ae3f2d3e9d6f7e2d46d2'

function collect({ name, path }) {
  const git = (...a) => execFileSync('git', ['-C', path, ...a], { encoding: 'utf8' }).trim()
  try {
    const commits = lines(git('log', `--since=${since}`, `--until=${until}`, '--reverse', '--pretty=format:%h\t%s'))
    const areas = new Map()
    for (const c of commits) {
      for (const f of lines(git('show', '--name-only', '--pretty=format:', c.split('\t')[0]))) {
        if (!f) continue
        const m = f.match(/^(apps|packages)\/([^/]+)/)
        const k = m ? `${m[1]}/${m[2]}` : f.includes('/') ? f.split('/')[0] : f
        areas.set(k, (areas.get(k) ?? new Set()).add(f))
      }
    }
    let stat = ''
    if (commits.length) {
      const base = git('rev-list', '-1', `--before=${since}`, 'HEAD') || EMPTY_TREE
      stat = git('diff', '--shortstat', base, 'HEAD')
    }
    // .claude/settings.local.json muuttuu jatkuvasti eikä ole työtä
    const status = lines(git('status', '--short')).filter((s) => !s.includes('.claude/settings.local.json'))
    return { name, commits, areas, stat, status }
  } catch (e) {
    return { name, error: String(e.message).split('\n')[0] }
  }
}

const all = repos.map(collect)
// hiljaiset repot (ei committeja, puhdas työpuu) kootaan yhdelle riville
const quiet = all.filter((r) => !r.error && !r.commits.length && !r.status.length)
const results = all.filter((r) => !quiet.includes(r))
const total = results.reduce((n, r) => n + (r.commits?.length ?? 0), 0)

const out = [`# Päivän yhteenveto ${date}`, '', `Yhteensä ${total} committia, ${results.filter((r) => r.commits?.length).length}/${all.length} repossa`, '']
for (const r of results) {
  out.push(`## ${r.name}`)
  if (r.error) { out.push(`(virhe: ${r.error})`, ''); continue }
  if (!r.commits.length) out.push('(ei committeja)')
  for (const c of r.commits) { const [h, s] = c.split('\t'); out.push(`- ${h} ${s}`) }
  if (r.stat) out.push('', r.stat)
  if (r.areas.size) out.push('', 'Alueet: ' + [...r.areas].sort((a, b) => b[1].size - a[1].size).map(([k, f]) => `${k} (${f.size})`).join(', '))
  if (r.status.length) out.push('', `Keskeneräistä (${r.status.length}):`, ...r.status.slice(0, 6).map((s) => `- ${s}`), ...(r.status.length > 6 ? [`- ... +${r.status.length - 6} muuta`] : []))
  out.push('')
}
if (quiet.length) out.push(`Hiljaisia: ${quiet.map((r) => r.name).join(', ')}`)
const text = out.join('\n').trimEnd()
console.log(text)

if (saveJson) {
  const jsonData = {
    date,
    generatedAt: new Date().toISOString(),
    repos: all.map((r) => ({
      name: r.name,
      commits: r.error ? [] : r.commits.map((c) => { const [h, s] = c.split('\t'); return { hash: h, message: s } }),
      stat: r.stat ?? '',
      areas: r.error ? [] : [...(r.areas ?? [])].sort((a, b) => b[1].size - a[1].size).map(([k, f]) => ({ area: k, files: f.size })),
      status: r.status ?? [],
      error: r.error ?? null,
    })),
  }
  writeFileSync(join(here, 'today.json'), JSON.stringify(jsonData, null, 2))
  console.log(`\nTallennettu today.json`)
}

if (writeDiary) {
  const file = join(here, 'PAIVAKIRJA.md')
  const header = '# Päiväkirja\n\nYksi osio per päivä. Git-osio tulee skriptistä (kaikki repot), käsin täytettävät kohdat on merkitty.\n'
  if (existsSync(file) && readFileSync(file, 'utf8').includes(`## ${date}\n`)) {
    console.log(`(PAIVAKIRJA.md sisältää jo päivän ${date}, ei lisätty)`)
  } else {
    const entry = ['', `## ${date}`, '']
    for (const r of results) {
      entry.push(`### ${r.name}`)
      if (r.error) entry.push(`- (virhe: ${r.error})`)
      else {
        entry.push(...(r.commits.length ? r.commits.map((c) => `- ${c.split('\t')[1]}`) : ['- (ei committeja)']))
        if (r.status.length) entry.push(`- Kesken: ${r.status.length} muutosta`)
      }
      entry.push('')
    }
    entry.push('**Huomenna**', '- ', '', '**Muuta** (päätökset, selvittelyt, joista ei jäänyt committia)', '- ', '')
    if (!existsSync(file)) appendFileSync(file, header)
    appendFileSync(file, entry.join('\n'))
    console.log('Lisätty PAIVAKIRJA.md')
  }
}
