// Compare vditor/src à une version amont de Vditor (npm) : que reste-t-il à porter ?
//   node scripts/diff-vditor.mjs [version] [--base version]
// Sans version : dernière publiée. Base par défaut : la version de vditor/package.json (celle d'où le fork est parti).
// Une fois une version examinée (voir UPSTREAM.md), la prendre comme --base pour ne voir que le delta suivant.
// Pour chaque fichier modifié entre la base et la version visée, `git merge-file` rejoue ce changement
// sur notre copie sans rien écrire : déjà appliqué, applicable sans conflit, ou conflit à résoudre.
// Nécessite git et tar.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const baseFlag = args.indexOf('--base')
const base = baseFlag >= 0 ? args[baseFlag + 1] : JSON.parse(readFileSync(join(root, 'vditor/package.json'), 'utf8')).version
const requested = args.find((a, i) => !a.startsWith('--') && i !== baseFlag + 1)
const target = requested ?? (await (await fetch('https://registry.npmjs.org/vditor/latest')).json()).version

// Télécharge et extrait vditor@version une fois ; renvoie le dossier `src` de l'archive.
const fetchSrc = async (version) => {
    const dir = join(tmpdir(), 'vditor-upstream', version)
    if (!existsSync(join(dir, 'package/src'))) {
        const res = await fetch(`https://registry.npmjs.org/vditor/-/vditor-${version}.tgz`)
        if (!res.ok) throw new Error(`vditor@${version} introuvable (${res.status})`)
        mkdirSync(dir, { recursive: true })
        writeFileSync(join(dir, 'pkg.tgz'), Buffer.from(await res.arrayBuffer()))
        execFileSync('tar', ['xzf', join(dir, 'pkg.tgz'), '-C', dir])
    }
    return join(dir, 'package/src')
}

const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])

const baseSrc = await fetchSrc(base)
const targetSrc = await fetchSrc(target)
const rels = [...new Set([...walk(baseSrc), ...walk(targetSrc)].map((f) => relative(f.startsWith(baseSrc) ? baseSrc : targetSrc, f)))].sort()
const read = (f) => (existsSync(f) ? readFileSync(f) : null)

const groups = { applied: [], clean: [], conflict: [], removed: [], added: [] }
for (const rel of rels) {
    const [b, t, l] = [join(baseSrc, rel), join(targetSrc, rel), join(root, 'vditor/src', rel)]
    const [bb, tb, lb] = [read(b), read(t), read(l)]
    if (bb && tb && bb.equals(tb)) continue
    if (!tb) { if (lb) groups.removed.push(rel); continue }
    if (!lb) { groups.added.push(`${rel} (absent chez nous)`); continue }
    if (!bb) { if (!lb.equals(tb)) groups.added.push(`${rel} (nouveau, différent chez nous)`); continue }
    const merged = spawnSync('git', ['merge-file', '-p', l, b, t], { maxBuffer: 1 << 26 })
    if (merged.status === null || merged.status < 0 || merged.status > 127) throw new Error(`git merge-file a échoué sur ${rel}`)
    if (merged.status > 0) groups.conflict.push(`${rel} (${merged.status} conflit${merged.status > 1 ? 's' : ''})`)
    else if (merged.stdout.equals(lb)) groups.applied.push(rel)
    else groups.clean.push(rel)
}

console.log(`Vditor : base ${base}, cible ${target}`)
const labels = {
    clean: 'À porter, sans conflit',
    conflict: 'À porter, avec conflit',
    added: 'Nouveaux fichiers amont',
    removed: 'Supprimés en amont (toujours présents chez nous)',
    applied: 'Déjà portés',
}
for (const key of ['clean', 'conflict', 'added', 'removed', 'applied']) {
    console.log(`\n${labels[key]} : ${groups[key].length}`)
    for (const f of groups[key]) console.log(`  ${f}`)
}
const todo = groups.clean.length + groups.conflict.length + groups.added.length + groups.removed.length
if (todo) {
    console.log(`\nDétail d'un fichier : git diff --no-index ${baseSrc}/<fichier> ${targetSrc}/<fichier>`)
}
console.log(todo ? `\n${todo} fichier(s) à examiner.` : '\nRien à porter.')
process.exitCode = todo ? 1 : 0
