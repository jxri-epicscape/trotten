// Päivän yhteenveto gitistä: commitit, muuttuneet tiedostot ja keskeneräiset muutokset.
// Käyttö: node today.mjs [YYYY-MM-DD] [--diary]
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, appendFileSync } from 'node:fs'

const args = process.argv.slice(2)
const writeDiary = args.includes('--diary')
const date = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? new Date().toLocaleDateString('sv-SE')

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()
const lines = (s) => (s ? s.split('\n') : [])

const since = `${date} 00:00`
const until = `${date} 23:59:59`
const commits = lines(git('log', `--since=${since}`, `--until=${until}`, '--reverse', '--pretty=format:%h\t%s'))

const files = new Map()
for (const c of commits) {
  const hash = c.split('\t')[0]
  for (const f of lines(git('show', '--name-only', '--pretty=format:', hash))) {
    if (f) files.set(f, (files.get(f) ?? 0) + 1)
  }
}

let stat = ''
if (commits.length) {
  const base = git('rev-list', '-1', `--before=${since}`, 'HEAD') || '4b825dc642cb6eb9a413ae3f2d3e9d6f7e2d46d2'
  stat = git('diff', '--shortstat', base, 'HEAD')
}

const versions = commits.map((c) => c.split('\t')[1].match(/^v(\d+)/)?.[1]).filter(Boolean)
const status = lines(git('status', '--short'))

const out = [`# Päivän yhteenveto ${date}`, '']
if (versions.length) out.push(`Versiot: v${versions[0]} -> v${versions[versions.length - 1]}`, '')
out.push(`## Commitit (${commits.length})`)
if (!commits.length) out.push('(ei committeja)')
for (const c of commits) {
  const [h, s] = c.split('\t')
  out.push(`- ${h} ${s}`)
}
if (stat) out.push('', stat)
out.push('', '## Tiedostot')
if (!files.size) out.push('(ei muutoksia)')
for (const [f, n] of [...files].sort((a, b) => b[1] - a[1])) out.push(`- ${f}: ${n} commitissa`)
out.push('', `## Keskeneräistä (${status.length})`)
if (!status.length) out.push('(puhdas työpuu)')
for (const s of status) out.push(`- ${s}`)

console.log(out.join('\n'))

if (writeDiary) {
  const file = 'PAIVAKIRJA.md'
  const header = '# Päiväkirja\n\nYksi osio per päivä. Git-osio tulee skriptistä, loput täytetään käsin.\n'
  if (existsSync(file) && readFileSync(file, 'utf8').includes(`## ${date}`)) {
    console.log(`\n(${file} sisältää jo päivän ${date}, ei lisätty)`)
  } else {
    const entry = [
      '',
      `## ${date}`,
      '',
      '**Tehty**',
      ...(commits.length ? commits.map((c) => `- ${c.split('\t')[1]}`) : ['- ']),
      '',
      '**Kesken**',
      ...(status.length ? status.map((s) => `- ${s}`) : ['- ']),
      '',
      '**Huomenna**',
      '- ',
      '',
      '**Muuta** (päätökset, selvittelyt, joista ei jäänyt committia)',
      '- ',
      '',
    ].join('\n')
    if (!existsSync(file)) appendFileSync(file, header)
    appendFileSync(file, entry)
    console.log(`\nLisätty ${file}`)
  }
}
