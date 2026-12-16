// Compare le tableau de UPSTREAM.md (colonne « Amont examiné ») aux dernières versions publiées en amont.
//   node scripts/check-upstream.mjs
// Écrit un rapport Markdown sur la sortie standard. Code de sortie : 0 à jour, 1 écarts, 2 erreur réseau ou tableau invalide.
// Un jeton GITHUB_TOKEN ou GH_TOKEN évite la limite de requêtes anonymes de l'API GitHub.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN

// Le jeton ne part que vers l'API GitHub, jamais vers les autres hôtes.
const json = async (url) => {
    const auth = token && url.startsWith('https://api.github.com/') ? { Authorization: `Bearer ${token}` } : {}
    const res = await fetch(url, { headers: { 'User-Agent': 'check-upstream', ...auth } })
    if (!res.ok) throw new Error(`${url} : ${res.status}`)
    return res.json()
}
const bare = (version) => version.replace(/^v/, '')
const release = async (repo) => ({
    latest: bare((await json(`https://api.github.com/repos/${repo}/releases/latest`)).tag_name),
    url: `https://github.com/${repo}/releases`,
})
const npm = async (name) => ({
    latest: (await json(`https://registry.npmjs.org/${name}/latest`)).version,
    url: `https://www.npmjs.com/package/${name}`,
})

// Nom de la colonne 1 de UPSTREAM.md vers la fonction qui renvoie { latest, url, outdated? }.
const checks = {
    'pdf.js': () => release('mozilla/pdf.js'),
    Vditor: () => npm('vditor'),
    Lute: () => release('88250/lute'),
    Mermaid: () => npm('mermaid'),
    KaTeX: () => npm('katex'),
    Vineflower: () => release('Vineflower/vineflower'),
    'Éditeur Word (docx-editor)': () => npm('@docx-editor.dev/react'),
    'xlsx (SheetJS)': async () => ({
        latest: bare((await json('https://git.sheetjs.com/api/v1/repos/sheetjs/sheetjs/tags?limit=1'))[0].name),
        url: 'https://git.sheetjs.com/sheetjs/sheetjs/tags',
    }),
    // Ici « examiné » est un commit de la branche dev : l'écart est le nombre de commits qui le suivent.
    'cweijan/vscode-office (dev)': async (examined) => {
        const { ahead_by: ahead, commits } = await json(`https://api.github.com/repos/cweijan/vscode-office/compare/${examined}...dev`)
        return {
            latest: ahead ? `${commits.at(-1).sha.slice(0, 8)} (${ahead} commit${ahead > 1 ? 's' : ''} de plus)` : examined,
            url: `https://github.com/cweijan/vscode-office/compare/${examined}...dev`,
            outdated: ahead > 0,
        }
    },
}

const rows = readFileSync(join(root, 'UPSTREAM.md'), 'utf8')
    .split('\n')
    .filter((line) => line.startsWith('|') && !/^\|[-| ]+\|$/.test(line))
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
    .filter(([name]) => name !== 'Composant')
const known = new Map(rows.map(([name, , examined]) => [name, examined]))

const stale = []
const errors = Object.keys(checks).filter((name) => !known.has(name)).map((name) => `${name} : absent du tableau de UPSTREAM.md`)
for (const [name, check] of Object.entries(checks)) {
    if (!known.has(name)) continue
    const examined = known.get(name)
    try {
        const { latest, url, outdated = latest !== examined } = await check(examined)
        if (outdated) stale.push({ name, examined, latest, url })
    } catch (error) {
        errors.push(`${name} : ${error.message}`)
    }
}

if (errors.length) {
    console.error(errors.join('\n'))
    process.exit(2)
}
if (!stale.length) {
    console.log('Tous les composants suivis sont à jour avec l\'amont.')
} else {
    console.log('Ces composants ont une version amont que UPSTREAM.md ne dit pas avoir examinée.\n')
    console.log('| Composant | Examiné | Amont | Lien |\n|---|---|---|---|')
    for (const { name, examined, latest, url } of stale) console.log(`| ${name} | ${examined} | ${latest} | ${url} |`)
    console.log('\nLire la nouvelle version (procédure de chaque composant dans `UPSTREAM.md`), reprendre ce qui est utile,')
    console.log('puis mettre à jour la colonne « Amont examiné » et la décision. Cette issue se ferme seule quand le tableau est à jour.')
}
process.exitCode = stale.length ? 1 : 0
