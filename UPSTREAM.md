# Composants copiés ou forkés

État au 16 décembre 2026, version 4.4.1. Ce fichier est exclu du paquet de l'extension (`.vscodeignore`). Il dit d'où vient chaque composant qui n'est pas une dépendance npm ordinaire, ce qui a été modifié localement et comment le mettre à jour. Le contexte est dans [audit.md](audit.md).

Le tableau est lu par [scripts/check-upstream.mjs](scripts/check-upstream.mjs), lancé chaque semaine par [upstream.yml](.github/workflows/upstream.yml). Il compare la colonne « Amont examiné » à la dernière version publiée en amont et ouvre une issue en cas d'écart. Garder le nom du composant (colonne 1) et une version nue dans les colonnes 2 et 3. Les dépendances npm ordinaires sont suivies par Renovate ([renovate.json](renovate.json)).

Une ligne « Amont examiné » en retard n'est pas une dette : elle dit jusqu'où l'amont a été lu. Après avoir lu une nouvelle version, y compris pour décider de ne rien reprendre, mettre la colonne à jour et noter la décision dans la section du composant.

| Composant | Embarqué | Amont examiné | Source | Écart local |
|---|---|---|---|---|
| pdf.js | 6.5.438 | 6.5.438 | [mozilla/pdf.js](https://github.com/mozilla/pdf.js/releases) | `extension.js`, `extension.css`, sous-ensemble de fichiers |
| Vditor | 4.0.0 | 4.0.1 | [Vanessa219/vditor](https://github.com/Vanessa219/vditor/releases) via [vscode-ext-studio/vditor](https://github.com/vscode-ext-studio/vditor) | 167 fichiers sur environ 264 |
| Lute | 1.7.3 | 1.7.8 | [88250/lute](https://github.com/88250/lute/releases) | binaire non reproductible, durci par `guardLute.ts` |
| Mermaid | 11.17.2 | 12.4.1 | [npm mermaid](https://www.npmjs.com/package/mermaid) | thèmes (`mermaidTheme.ts`) |
| KaTeX | 0.19.1 | 0.19.1 | [npm katex](https://www.npmjs.com/package/katex) | aucun |
| Vineflower | Fernflower 2020 | 1.12.0 | [Vineflower/vineflower](https://github.com/Vineflower/vineflower/releases) | aucun |
| xlsx (SheetJS) | 0.20.3 | 0.20.3 | [git.sheetjs.com](https://git.sheetjs.com/sheetjs/sheetjs/tags) | aucun |
| cweijan/vscode-office (dev) | 4.2.2 | 8055badd | [branche dev](https://github.com/cweijan/vscode-office/tree/dev) | fork autonome |
| x-spreadsheet | 1.1.9 | non suivi | [myliang/x-spreadsheet](https://github.com/myliang/x-spreadsheet) | code propre au fork |
| plantuml-encoder | non suivi | non suivi | copie de Vditor | aucun |
| woff2_decompress_binding | non suivi | non suivi | origine non consignée | aucun |

## pdf.js

- Dossier : [resource/pdf](resource/pdf). Release officielle `pdfjs-6.5.438-dist.zip`, embarquée le 15 décembre 2026 (commit 6fd6241).
- Fichiers à nous : `extension.js`, `extension.css` et `web/locale/locale.json` (filtré sur les 10 langues gardées, avec des alias). Tout le reste est identique octet à octet à la release.
- Omis volontairement : cartes `.map`, `pdf.renderer.mjs`, `pdf.sandbox.mjs`, démo et débogueur, 103 langues, 4 images non référencées, QuickJS et replis sans wasm (les scripts de formulaire PDF ne sont pas exécutés).
- Mise à jour : `node scripts/update-pdfjs.mjs [version]` remplace les fichiers déjà présents. `--check` vérifie l'identité sans rien écrire (sortie en erreur au moindre écart). Ensuite, tester les annotations et leur enregistrement, et vérifier que `extension.js` suit encore le DOM de `viewer.html`.

## Vditor

- Dossier : [vditor/src](vditor/src). Le fork `vscode-ext-studio/vditor` de cweijan est parti de Vditor 4.0.0 et a été intégré au dépôt le 19 juin 2026 (commit 7c6caf5). [vditor/package.json](vditor/package.json) garde la version de base (4.0.0) : c'est la base des fusions à trois voies.
- Aucune fusion directe n'est possible (167 fichiers divergent). Les correctifs amont se portent à la main : `node scripts/diff-vditor.mjs [version] [--base version]` télécharge le paquet npm et rejoue chaque changement amont sur notre copie avec `git merge-file`, sans rien écrire. Il classe les fichiers en déjà portés, applicables sans conflit, en conflit, nouveaux ou supprimés. Après examen d'une version, la passer en `--base` pour ne voir que le delta suivant. Porter à la main les correctifs de sécurité en priorité.
- 4.0.1, examinée le 16 décembre 2026 (les correctifs repris sont dans le commit 07214bc). Restent volontairement à part :
  - option `inlineMath` (`index.ts`, `constants.ts`, `setLute.ts`) : appelle `lute.SetInlineMath`, absent de Lute 1.7.3. Bloquée par la mise à jour de Lute.
  - blockquotes et callouts redessinés (`_reset.less`, `index.less`) : choix de style, nos thèmes gardent leur apparence.
  - `export/index.ts`, `mediaRender.ts`, `previewRender.ts` : méthodes statiques de Vditor que l'extension n'utilise pas.
  - paramètre `?v=` de Mermaid dans `mermaidRender.ts` : sans objet, les scripts sont servis depuis le paquet.

## Lute

- Fichier : [vditor/src/js/lute/lute.min.js](vditor/src/js/lute/lute.min.js), version 1.7.3 compilée avec go1.17.13, intégrée le 19 juin 2026, dernière modification du fichier le 1er juillet 2026 (commit c72fbff, fork de cweijan). Vditor 4.0.1 livre la 1.7.6, l'amont est en 1.7.8.
- Le binaire est du JavaScript généré par GopherJS et n'est pas reproductible ici. [guardLute.ts](vditor/src/ts/markdown/guardLute.ts) filtre les balises dangereuses en sortie ([test](test/markdown/guardLute.test.mjs)).
- Ne recompiler (GopherJS depuis le tag voulu, voir le dossier `javascript` du dépôt Lute) que si un bug ou l'option `inlineMath` le justifie. Après remplacement, rejouer les tests Markdown et vérifier `guardLute`.

## Mermaid et KaTeX

- Dépendances npm de développement, épinglées sans plage : `mermaid` et `katex` dans [package.json](package.json). [vditor/vite.config.ts](vditor/vite.config.ts) en copie les fichiers prêts à l'emploi dans `dist/js` (`mermaid.min.js`, `katex.min.js`, `katex.min.css`, `mhchem.min.js`, polices `.woff2`) à chaque build de Vditor. La sortie est identique octet à octet à l'ancienne copie.
- Mettre à jour ces deux paquets par npm suffit. Mermaid 12 existe (12.4.1), l'extension reste en 11.17.2, dernière version 11 : la majeure est à tester (thèmes de `mermaidTheme.ts`, rendu des diagrammes existants).
- KaTeX est aussi lu à l'exécution par l'export Markdown depuis `resource/markdown/dist/js/katex`.

## Vineflower

- Fichier : [resource/java-decompiler.jar](resource/java-decompiler.jar), Fernflower de JetBrains (IntelliJ 2020.2), ajouté en 2021 (commit 00cab4d, historique de cweijan). Aucune modification locale.
- Le moteur est remplaçable par Vineflower (1.12.0), maintenu. Décision en attente (voir audit.md, lot 6). Avant de remplacer le jar, tester la ligne de commande dans [javaDecompilerProvider.ts](src/provider/javaDecompilerProvider.ts).

## xlsx (SheetJS)

- Tarball du CDN de SheetJS, déclaré dans [package.json](package.json). Le gestionnaire de paquets et Renovate ne le mettent pas à jour : seul `scripts/check-upstream.mjs` le suit, via les tags de git.sheetjs.com.
- Pour mettre à jour : changer l'URL (`https://cdn.sheetjs.com/xlsx-<version>/xlsx-<version>.tgz`), relancer l'installation et les tests `test/spreadsheet`.

## Fork amont cweijan/vscode-office

- Ce dépôt est parti de cweijan/vscode-office 4.2.2. `main` amont n'a ni tag ni release. La branche `dev` est en 4.2.3 (tête `8055badd`).
- Examinée le 16 décembre 2026 : titre d'image (`Image.tsx`), clic sur iframe (`htmlInlineEditor.ts`) et `pointer-events` des iframes (`_obsidian.less`) repris, Node 22 en CI déjà en place. Plus aucun écart de code avec `dev` hors `changelog.md` et `package.json` (numéro de version).
- Suivi : le workflow hebdomadaire signale tout nouveau commit de `dev` après `8055badd`. Pour le détail : `gh api repos/cweijan/vscode-office/compare/<sha>...dev`.

## Composants sans suivi automatique

- **x-spreadsheet** ([src/react/view/excel/x-spreadsheet](src/react/view/excel/x-spreadsheet)) : copie JavaScript de x-spreadsheet 1.1.9 faite en 2025 (commit 48b10e4), 145 fichiers. L'amont est inactif depuis 2024 et 69 commits propres s'y sont ajoutés : c'est désormais du code du dépôt. Ne pas y toucher sans besoin fonctionnel.
- **plantuml-encoder** ([vditor/src/js/plantuml](vditor/src/js/plantuml)) : copie de Vditor, 29 Ko. Le paquet npm `plantuml-encoder` 1.4.0 produit une autre sortie sur les mêmes textes, ce n'est donc pas un remplacement direct. À laisser tant qu'aucun bug n'apparaît.
- **woff2_decompress_binding.js** ([public](public/woff2_decompress_binding.js)) : binding Emscripten du décodeur woff2, ajouté avec le visionneur de polices en 2024 (commit a8cfa42, historique de cweijan). Origine exacte non consignée.
- **`@cweijan/exceljs` 5.0.3** : fork d'exceljs (amont 4.4.0), suivi par Renovate comme dépendance npm. Les sources du fork sont introuvables et il n'a qu'un mainteneur (décision en attente, audit.md, lot 6).
- **`html-to-docx` 2.0.0** : dépendance npm directe, suivie par Renovate.
- **`patch-package`** : volontairement absent, aucun correctif npm n'existe.
