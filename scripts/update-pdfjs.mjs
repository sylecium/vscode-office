// Met à jour resource/pdf depuis une release officielle de pdf.js, ou vérifie qu'elle est identique.
//   node scripts/update-pdfjs.mjs [version] [--check]
// Sans version : dernière release. Avec --check, ne modifie rien et sort en erreur s'il existe un écart.
// Nécessite `unzip`. resource/pdf/extension.* et web/locale/locale.json sont à nous : jamais touchés.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const target = join(root, 'resource/pdf')
const args = process.argv.slice(2)
const check = args.includes('--check')
const requested = args.find((a) => !a.startsWith('--'))

// Fichiers de la release que le paquet n'embarque volontairement pas (cartes, scripts de PDF, replis sans wasm, démo).
const omitted = /\.map$|^build\/pdf\.(renderer|sandbox)\.mjs$|^web\/debugger\.|^web\/compressed\.tracemonkey|^web\/locale\/|^web\/wasm\/(.*quickjs.*|.*_nowasm_fallback\.js)$/i
const ours = new Set(['web/locale/locale.json'])

const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])
const files = (dir, sub) => walk(join(dir, sub)).map((f) => relative(dir, f).split('\\').join('/'))
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')

const headers = process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}
const tag = requested
    ? `v${requested.replace(/^v/, '')}`
    : (await (await fetch('https://api.github.com/repos/mozilla/pdf.js/releases/latest', { headers })).json()).tag_name
const version = tag.slice(1)

const tmp = mkdtempSync(join(tmpdir(), 'pdfjs-'))
try {
    const res = await fetch(`https://github.com/mozilla/pdf.js/releases/download/${tag}/pdfjs-${version}-dist.zip`)
    if (!res.ok) throw new Error(`téléchargement impossible (${res.status}) : ${tag}`)
    writeFileSync(join(tmp, 'dist.zip'), Buffer.from(await res.arrayBuffer()))
    execFileSync('unzip', ['-oq', join(tmp, 'dist.zip'), '-d', join(tmp, 'dist')])
    const upstream = join(tmp, 'dist')

    const local = [...files(target, 'build'), ...files(target, 'web'), 'LICENSE'].filter((f) => !ours.has(f))
    const different = []
    const removed = []
    for (const f of local) {
        if (!existsSync(join(upstream, f))) removed.push(f)
        else if (sha(join(upstream, f)) !== sha(join(target, f))) different.push(f)
    }
    // Les images non référencées par le viewer (les 4 omises depuis la 6.5) ne comptent pas comme nouvelles.
    const viewerCode = ['viewer.css', 'viewer.mjs'].map((f) => readFileSync(join(upstream, 'web', f), 'utf8')).join()
    const added = [...files(upstream, 'build'), ...files(upstream, 'web')]
        .filter((f) => !omitted.test(f) && !ours.has(f) && !existsSync(join(target, f)))
        .filter((f) => !f.startsWith('web/images/') || viewerCode.includes(f.slice('web/images/'.length)))

    // locale.json est filtré à la main : on signale seulement un changement sur les langues gardées.
    const mapping = (f) => JSON.parse(readFileSync(f, 'utf8'))
    const upLocale = mapping(join(upstream, 'web/locale/locale.json'))
    const ownLocale = mapping(join(target, 'web/locale/locale.json'))
    const localeStale = Object.keys(ownLocale).filter((k) => k in upLocale && upLocale[k] !== ownLocale[k])
    const localeDirs = readdirSync(join(target, 'web/locale'), { withFileTypes: true }).filter((e) => e.isDirectory())
    const localeMissing = localeDirs.filter((e) => !existsSync(join(upstream, 'web/locale', e.name))).map((e) => e.name)

    if (!check) {
        for (const f of different) copyFileSync(join(upstream, f), join(target, f))
        for (const e of localeDirs.filter((d) => !localeMissing.includes(d.name))) {
            copyFileSync(join(upstream, 'web/locale', e.name, 'viewer.ftl'), join(target, 'web/locale', e.name, 'viewer.ftl'))
        }
    }

    console.log(`pdf.js ${version} (${check ? 'vérification' : 'mise à jour'})`)
    console.log(`  fichiers ${check ? 'différents' : 'remplacés'} : ${different.length}`)
    for (const f of different) console.log(`    ${f}`)
    for (const [label, list] of [
        ['absents de la release (conservés, à supprimer à la main si obsolètes)', removed],
        ['nouveaux dans la release (non copiés, à examiner)', added],
        ['entrées de locale.json qui diffèrent', localeStale],
        ['langues absentes de la release', localeMissing],
    ]) {
        if (list.length) console.log(`  ${label} :\n${list.map((f) => `    ${f}`).join('\n')}`)
    }
    if (!check) {
        console.log('\nÀ faire ensuite : mettre à jour UPSTREAM.md, tester annotations et enregistrement du PDF,')
        console.log('puis vérifier que extension.js suit encore le DOM de viewer.html.')
    }
    process.exitCode = check && (different.length || removed.length || added.length) ? 1 : 0
} finally {
    rmSync(tmp, { recursive: true, force: true })
}
