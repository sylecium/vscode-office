# Audit de conception

État au 15 décembre 2026, sur la version 4.4.1 (`HEAD` 07214bc). Ce fichier est exclu du paquet de l'extension (`.vscodeignore`). Il complète [backlog.md](backlog.md), dont plusieurs entrées sont périmées (voir la section Forks).

L'audit est en lecture seule : rien n'a été modifié dans le code. Il a été produit par cinq analyses indépendantes (taille du paquet, performance, forks et suivi amont, architecture, dépendances et code mort) puis recoupé. Les gains de taille sont exprimés en octets compressés (zip du `.vsix`) sauf mention contraire.

## 1. Verdict

L'extension est saine. `npm audit` ne signale aucune vulnérabilité, l'activation prend environ 65 ms, les modules lourds (Mermaid, KaTeX, `puppeteer-core`, `html-to-docx`, `pdf-lib`, `highlight.js`) ne sont chargés qu'à la demande, et la couche `react` n'importe rien de l'hôte.

Les vrais problèmes sont :

1. quelques bibliothèques qui pèsent beaucoup pour peu d'usage (`iconv-lite`, `highlight.js` complet, cmaps PDF, icônes IA en base64) ;
2. la RAM des webviews gardées vivantes et l'absence de garde-fou sur les gros fichiers (CSV, 7z, xlsx) ;
3. l'absence de suivi des composants copiés ou forkés ;
4. un filet qualité incomplet (pas de typecheck en CI, 14 261 lignes de JS non contrôlées, protocole de messages non typé).

## 2. Constats

### 2.1 Poids du paquet

Le `.vsix` du 14 décembre fait 12,1 Mo (36,9 Mo décompressés, 1735 fichiers). Il est antérieur à `HEAD` : le prochain paquet grossira d'environ 450 Ko, car pdf.js 6.5 est livré non minifié.

Répartition décompressée : `resource/markdown` 11,3 Mo, `out/webview` 9,2 Mo, `resource/pdf` 5 Mo, `out/node_modules` 3,9 Mo, `out/extension.js` 1,8 Mo, `7zz.wasm` 1,65 Mo, `java-decompiler.jar` 1,5 Mo, `icons/` 1 Mo, `theme/` 0,66 Mo.

| Poste | Taille | Gain estimé | Risque |
|---|---|---|---|
| cmaps PDF `*-UTF8-*` et `*-UTF32-*` (25 fichiers, hors cmaps prédéfinies PDF) | 412 Ko | 410 Ko | faible |
| `highlight.js` complet ([build.ts:14](build.ts)), utilisé seulement par l'export Markdown ([markdown-pdf.js:94](src/service/markdown/markdown-pdf.js)) | 317 Ko | 260 Ko avec `lib/common` | faible |
| `iconv-lite` : 481 Ko bruts dans `extension.js` et autant dans le chunk Excel | 194 Ko et environ 120 Ko | 250 à 300 Ko | moyen |
| Icônes de fournisseurs IA en base64 dans Vditor (`deepseek.ico` 210 Ko, `huggingface.ico` 206 Ko) | 146 Ko | 150 à 180 Ko | nul |
| pdf.js 6.5 non minifié (`pdf.worker.mjs` 2,25 Mo, `pdf.mjs`, `viewer.mjs`, `viewer.css`) | environ 3,9 Mo bruts | 190 Ko | faible à moyen |
| `jszip` bundlé deux fois dans le webview (100 Ko chacun) | 97 Ko | 100 Ko | faible |
| Codicon : TTF de 125 Ko plus copie base64 dans `index.css` | environ 120 Ko | 100 Ko | faible à moyen |
| `logo.png` 433x414 | 130 Ko | 75 à 90 Ko | nul |
| KaTeX en double (npm et copie Vditor, même version 0.19.1) | 77 Ko | 77 Ko | faible |
| `@codemirror/language-data` entièrement inliné dans `index.min.js` de Vditor | 442 Ko | 150 à 250 Ko | moyen |

Total réaliste : environ 1,5 Mo sur 12,1 Mo (vers 10,6 Mo), 1,7 Mo avec le filtre des langages CodeMirror.

Options plus lourdes, hors total car elles supposent un téléchargement à la demande : `7zz.wasm` (666 Ko, utilisé seulement pour les `.7z`), `java-decompiler.jar` (480 Ko), `pdf-lib` (224 Ko, utilisé seulement pour les signets de l'export PDF).

Sans gain notable : Mermaid (908 Ko), Lute (488 Ko), `puppeteer-core`, `heic2any`, `icons/` (1263 SVG déjà optimisés), `theme/material-icons.json`, `syntaxes/`. Le `.vscodeignore` est correct. `vditor/dist` et `resource/markdown/dist` sont identiques (copie de build), et exclus du paquet.

### 2.2 Performance (CPU, RAM, ouverture)

Déjà sain : activation environ 65 ms et 8 Mo de tas, Mermaid et KaTeX chargés seulement si le document en contient, aperçu instantané borné à 8000 caractères, synchronisation Markdown débouncée, Excel en canvas avec écouteurs libérés dans `destroy()`, PDF sauvegardé par delta, découpage des vues par route.

Problèmes, par impact décroissant :

1. **`retainContextWhenHidden: true` sur presque tous les viewers** ([extension.ts:24-44](src/extension.ts)). Un onglet PDF ou Markdown caché garde son DOM et son moteur (Lute, worker pdf de 2,2 Mo). Seuls image et class en sont exemptés. Non mesuré en Mo par onglet.
2. **CSV sans seuil de taille** ([excel_reader.ts:606](src/react/view/excel/excel_reader.ts)). Mesure synthétique : 1 million de lignes sur 10 colonnes (59 Mo) occupent environ 946 Mo, soit 16 fois la taille du fichier, avec 1,5 s de parsing. Le CSV s'ouvre par défaut dans Excel.
3. **Sauvegardes envoyées en `number[]`** : [excel_writer.ts:164](src/react/view/excel/excel_writer.ts), [Parquet.tsx:146](src/react/view/parquet/Parquet.tsx), [XmindViewer.tsx:185](src/react/view/xmind/XmindViewer.tsx), Word. Un xlsx de 20 Mo devient un tableau de 20 millions de nombres copié par le clone structuré. Le PDF envoie déjà un `Uint8Array`.
4. **Archives 7z, rar, zip dans l'hôte** : [sevenZipHandler.ts:214](src/provider/compress/sevenZipHandler.ts) instancie un module wasm neuf de 1,6 Mo à chaque appel et `callMain` est synchrone. Un gros 7z fige tous les autres extensions. Les archives zip, rar et tar sont lues entièrement en mémoire hôte pendant toute la vie de la webview.
5. **Ouverture xlsx** : [excel_reader.ts:463](src/react/view/excel/excel_reader.ts) décompresse le fichier trois fois (`normalizeNoteParts`, `readWorkbookSortStateXml`, ExcelJS), dans le thread principal du webview.
6. **PowerPoint** : [PowerPoint.tsx:228](src/react/view/powerpoint/PowerPoint.tsx) rend toutes les miniatures séquentiellement avant la fin du chargement.
7. **Markdown** : [markdownEditorProvider.ts:217](src/provider/markdownEditorProvider.ts) relit tout le fichier sur disque à chaque synchronisation (400 ms après une pause). Coûteux sur plusieurs Mo, ou en SSH et WSL. Non mesuré.
8. **Cartes d'icônes** : [reactApp.ts:27](src/common/reactApp.ts) injecte environ 418 Ko de JSON dans le HTML de chaque webview, alors que seules les vues zip et git history s'en servent.
9. Mineurs : `Excel.tsx` refait un rendu complet à chaque mutation de `<head>` (styles antd), EPUB calcule toutes les positions avant d'afficher, le watcher git history écoute `repo/**` sans filtre en amont, l'extension s'active à l'ouverture de tout fichier YAML ou XML.

Non confirmé : les temps réels dans VS Code (parse des 3,2 Mo de Vditor), la RAM par webview retenue, le tas hôte lors d'un gros 7z.

### 2.3 Forks et suivi amont

Correctif de `backlog.md` : le visionneur PDF est en pdf.js 6.5.438 (identique à l'amont, octet à octet, hors `resource/pdf/extension.js` et `extension.css`), `html-to-docx` 2.0.0 est une dépendance directe, il n'y a plus de `scripts/` ni de `postinstall`. `vditor/dist` et `resource/markdown/dist` sont des sorties de build, la source est `vditor/src`.

| Composant | Embarqué | Amont | Écart local | Effort de mise à jour |
|---|---|---|---|---|
| pdf.js (`resource/pdf`) | 6.5.438 | 6.5.438 | `extension.js` (276 lignes) et `extension.css` seulement | faible, mécanisable |
| Vditor (`vditor/src`) | base 4.0.0 (fork cweijan de juin) | 4.0.1 (18 oct) | 167 fichiers sur environ 264, 9 200 lignes | manuel, delta amont de 204 lignes dont seul `inlineMath` reste à porter |
| Lute | binaire 1.7.3 (go1.17), non reproductible | 1.7.8 | durci par `guardLute.ts` | moyen à élevé |
| Mermaid | 11.17.2 | 12.4.1 (11.x s'arrête à 11.17.2) | thèmes dans `mermaidTheme.ts` | faible en patch, majeure à tester |
| KaTeX et mhchem | 0.19.1 | 0.19.1 | aucun | aucun écart |
| `x-spreadsheet` (`src/react/view/excel/x-spreadsheet`) | copie JS de 2025 (145 fichiers, 13 274 lignes) | 1.1.9, inactif depuis 2024 | 69 commits propres | sans objet, c'est du code propre au fork |
| `@cweijan/exceljs` | 5.0.3 | exceljs 4.4.0 | sources introuvables, un seul mainteneur | décision à prendre |
| `xlsx` | 0.20.3 (tarball CDN SheetJS) | 0.20.3 | aucun | manuel, à jour, hors `npm audit` |
| `@mind-elixir/import-xmind`, `7z-wasm`, `node-unrar-js` | à jour | à jour | aucun | aucun écart |
| Décompilateur Java (`resource/java-decompiler.jar`) | Fernflower de 2020 (IntelliJ 2020.2) | Vineflower 1.12.0 | aucun | moyen (tester la ligne de commande) |

Écart avec l'amont cweijan/vscode-office : le fork est parti de 4.2.2. `main` amont n'a pas bougé, aucun tag ni release n'existe. La branche `dev` amont a 4 commits d'avance (4.2.3), non repris : titre d'image ([Image.tsx](src/react/view/image/Image.tsx), 5 lignes), clic sur iframe dans l'éditeur HTML inline ([htmlInlineEditor.ts](vditor/src/ts/htmlInline/htmlInlineEditor.ts), 6 lignes), correctif CSS `pointer-events` (8 lignes), Node 22 en CI. Environ 20 lignes à reprendre.

Suivi actuel : aucun. Ni Dependabot ni Renovate, ni fichier de provenance, ni workflow de veille. Les relevés de `backlog.md` sont faits à la main.

Dépendances abandonnées mais fonctionnelles : `pdf-lib` 1.17.1 (2022), `epubjs` 0.3.93, `heic2any`, `utif`, `save-svg-as-png`, `markdown-it-checkbox`, `chrome-finder`. Les 4 paquets `@eigenpal/docx-editor-*` 1.9.0 sont marqués `deprecated` sur npm.

### 2.4 Architecture et maintenabilité

Graphe régénéré le 15 décembre sur `src/` : 3723 nœuds, 8861 arêtes, 155 communautés, 96 % d'arêtes extraites et 4 % inférées. Noeuds les plus connectés : `DataProxy`, `h()` (x-spreadsheet), `GitHistoryView()`, `Spreadsheet`, `$t()`. Il reste 2 cycles d'import, tous deux dans le client HTTP (`requestParser` avec `curlRequestParser` et `httpRequestParser`). Le cycle `excel_find` a disparu depuis la dernière génération. Les 45 SVG de `src` n'ont pas été extraits (aucun intérêt architectural). Le rapport de graphify indique « 58 files » car il ne compte que les fichiers relus lors de la mise à jour incrémentale.

Constats :

1. **Pas de typecheck en CI.** [main.yml](.github/workflows/main.yml) lance eslint, `npm test` et le build, mais jamais `typecheck` ([package.json:971](package.json)). 14 261 lignes de JS (x-spreadsheet, `src/service/markdown/*.js`) ne sont ni typées ni lintées. `import-x` est chargé dans [eslint.config.mjs](eslint.config.mjs) sans règle `no-cycle`.
2. **Protocole extension et webview non typé.** `Handler.on/emit` ([handler.ts](src/common/handler.ts)) manipule des chaînes et du `any` (171 `.on`, 186 `.emit`). `Handler.on` supprime silencieusement le premier écouteur déjà inscrit sur le même événement ([handler.ts:11-16](src/common/handler.ts)). Les types `GitHistoryExtensionEvents` et `GitHistoryWebviewEvents` ([messages.ts](src/gitHistory/types/messages.ts)) ne sont utilisés nulle part. [react/view/gitHistory/types.ts](src/react/view/gitHistory/types.ts) duplique [gitHistory/types/git.ts](src/gitHistory/types/git.ts). Traité au lot 5 pour git history et le comportement de `Handler.on` (section 7).
3. **Composants monolithiques.** `GitHistoryView` ([GitHistory.tsx:115-1692](src/react/view/gitHistory/GitHistory.tsx)) : une fonction d'environ 1 580 lignes avec 50 `useState`. `Epub` ([Epub.tsx:104](src/react/view/epub/Epub.tsx)) : environ 650 lignes. [markdownEditorProvider.ts](src/provider/markdownEditorProvider.ts) mélange synchronisation, export et environ 130 lignes de logique IA, avec 4 `as any` sur `vscode.lm`. Partiellement traité au lot 5 : AI extraite du provider, `GitHistoryView` et `Epub` allégés par des hooks (section 7).
4. **Build web.** `extension.ts` et `extension.web.ts` dupliquent l'enregistrement de 3 commandes et des 2 éditeurs Markdown. Trois mécanismes distincts détectent le mode web (`isWeb`, `isWebExtensionHost()`, `vscode.env.uiKind`). Les shims [fs.ts](src/shims/fs.ts) renvoient des valeurs plausibles mais fausses (`existsSync` toujours `false`), et [path.ts](src/shims/path.ts) perd le `/` initial dans `join` et `dirname`. Aucun appel n'est touché aujourd'hui : piège latent. Traité au lot 5, sauf la duplication de l'enregistrement des commandes (section 7).
5. **Tests.** `npm test` liste 22 fichiers à la main ([package.json:974](package.json)) : un nouveau test est ignoré s'il n'y est pas ajouté. [wikilinkBoundary.test.mjs](test/markdown/wikilinkBoundary.test.mjs) est absent. Non couverts : client HTTP (3,8k lignes), IA, `commitService`, yaml et xml, tous les composants React. Le glob de `npm test` est déjà en place ; le lot 5 ajoute des tests pour `commitService`, la requête IA, les shims web et la parité i18n.
6. **i18n.** Trois systèmes plus celui de Vditor. `package.json` ne contient aucune référence `%clé%` : les `package.nls.*.json` sont des messages d'exécution, donc les titres de commandes et de réglages ne sont pas localisés. 8 langues sur 9 n'ont pas `ext.viewer.changedOnDisk` et `ext.viewer.reload`, et 8 clés React manquent dans 8 langues (repli sur l'anglais). Traité au lot 5 (section 7).
7. **Fonction IA.** Utile mais surdimensionnée (environ 538 lignes dans `src` et 1 335 dans Vditor, aucun test). Modèles par défaut périmés ([customAIClient.ts:15-20](src/service/ai/customAIClient.ts)). La clé API est conservée dans le `localStorage` de la webview ([aiDialog.ts:18-25](vditor/src/ts/ui/aiDialog.ts)) au lieu de `SecretStorage`. Traité au lot 5, sauf quelques défauts de Gemini signalés (section 7).
8. **Couches.** Une seule inversion `common` vers `service` ([reactApp.ts:3](src/common/reactApp.ts)). Deux schémas de découpage coexistent : par fonctionnalité (`src/gitHistory`) et par couche technique (`src/provider`, où `http`, `yaml` et `xml` sont des fonctionnalités).

### 2.5 Dépendances, code mort, fichiers générés

- `package-lock.json` (901 paquets) et `bun.lock` coexistent. `bun.lock` est ignoré par git, périmé (contient encore `vscode-html-to-docx@1.1.3`), et la CI n'utilise que `npm ci`.
- `.npmrc` (`legacy-peer-deps=true`) est nécessaire : les `prosemirror-*` sont des pairs de `@eigenpal/docx-editor-react`. Il masque un conflit réel (`eslint-plugin-react` 7.37.5 incompatible avec eslint 10).
- `overrides` : `fast-xml-parser` 5.12.1 force la v5 alors que `@mind-elixir/import-xmind` déclare `^4.5.0` ; `cross-spawn` et `image-size` sont épinglés. À réévaluer.
- Placement `dependencies` ou `devDependencies` : `vsce package --no-dependencies` et les externals bundlés dans `out/node_modules` rendent le placement sans effet sur le paquet. Ne pas y toucher.
- Doublons fonctionnels sans action : `xlsx` et exceljs (hybride voulu), `7z-wasm`, `node-unrar-js`, `tar`, `@zip.js` (à ne pas toucher sans tests), 39 paquets en plusieurs versions dans le lock.
- Fichiers morts : `resource/markdown/ai-i18n.js` (178 lignes), [getIcon.ts](src/service/icon/getIcon.ts), [themePickerFloatingPanel.ts](vditor/src/ts/ui/themePickerFloatingPanel.ts), `vditor/src/types/index.d.ts` (à vérifier avec `typecheck`), la clé `ext.markdown.wikilinkNotFound` (les `icons/angular-*.svg` signalés comme orphelins sont en fait tous référencés par `theme/material-icons.json`), `deactivateHttp`, `callCustomAI` et quelques exports sans consommateur.
- Fonction Sponsor désactivée : `sponsorBaseUrl` n'est jamais défini ([reactApp.ts:28](src/common/reactApp.ts)), donc `Sponsor` et `SponsorBar` rendent `null` dans 6 vues. Concerne aussi `resource/sponsor/` et `vditor/src/ts/toolbar/SponsorPanel.ts`.
- Tests cassés : [excelJs_performance_test.js](test/excelJs_performance_test.js) importe `exceljs`, non installé. `xlsx_performance_test.js` est hors `npm test`.
- Générés et ignorés : `src/graphify-out/` (192 Ko, cache de graphify recréé à chaque mise à jour car la racine analysée est `src/` ; ignoré par git et par `.vscodeignore`, à laisser), `vscode-office-4.4.1.vsix` (périmé), `out/`, `vditor/dist/`, `resource/markdown/dist/`.
- `vscode-office.request`, `copy-request-as-curl` et `_openDocumentLink` sont enregistrées sans être déclarées dans `contributes.commands` (acceptable pour des commandes internes).

## 3. Bun comme gestionnaire de paquets

Constat mesuré dans le scratchpad (copie de `package.json` et `.npmrc`) : `bun install --lockfile-only` résout les 877 paquets en 5,4 s et produit un `bun.lock` propre de 231 Ko. Les mêmes avertissements de pairs incorrects (`eslint@10.17.0`, `markdown-it@15.1.0`) apparaissent, sans bloquer.

Ce que cela apporte :
- installation et résolution nettement plus rapides, un seul lockfile texte lisible en diff ;
- exécution directe des scripts avec `bun run` ;
- CI plus rapide avec `oven-sh/setup-bun` et `bun install --frozen-lockfile`.

Ce que cela contraint :
- il faut retirer `package-lock.json` pour n'avoir qu'un lockfile, et retirer `bun.lock` de `.gitignore` ;
- `.npmrc` (`legacy-peer-deps`) est ignoré par bun, qui installe les pairs et avertit. À valider que le build et les 22 tests passent à l'identique ;
- `vsce package` et `vscode:prepublish` appellent `npm run` en interne : Node et npm restent nécessaires pour le packaging (le script peut devenir `bun run build`, mais `vsce` lui-même reste exécuté par Node) ;
- `vite`, `esbuild` et `vsce` tournent sous Node (`#!/usr/bin/env node`) sauf à forcer `bun --bun`, non recommandé ici sans test ;
- les `overrides` de `package.json` sont lus par bun mais la sémantique est à vérifier sur `epubjs > @xmldom/xmldom`, `cross-spawn`, `image-size`, `fast-xml-parser` ;
- le tarball `xlsx` du CDN SheetJS se résout bien, mais sans suivi automatique de version ;
- la prise en charge de `bun.lock` par Dependabot est à confirmer. Renovate la gère.

## 4. Recommandations

Chaque lot est indépendant. L'ordre proposé va du moins risqué au plus structurant.

### Lot 1. Hygiène du dépôt (sans risque, environ une demi-journée)

| Action | Apporte | Contraint |
|---|---|---|
| Adopter bun : regénérer `bun.lock`, supprimer `package-lock.json`, retirer `bun.lock` de `.gitignore`, passer la CI à `bun install --frozen-lockfile`, remplacer `npm run build` par `bun run build` dans `vscode:prepublish` | un seul lockfile, installation rapide | valider build, tests et packaging ; Node reste requis par `vsce` |
| Supprimer `src/graphify-out/`, `ai-i18n.js`, `getIcon.ts`, `themePickerFloatingPanel.ts`, le test `excelJs_performance_test.js`, les 6 `angular-*.svg`, la clé nls inutilisée | moins de bruit, moins de surface à maintenir | vérifier `vditor/src/types/index.d.ts` par `typecheck` avant suppression |
| Retirer le code Sponsor désactivé (6 vues, `SponsorPanel.ts`, `resource/sponsor/`) | moins de composants à maintenir | si le sponsoring doit revenir, à recréer ; c'est un choix de produit |
| Ajouter `typecheck` à la CI et la règle `import-x/no-cycle` | détecte les erreurs que vite et esbuild ne voient pas | peut révéler des erreurs latentes au premier passage |
| Remplacer la liste de tests de `npm test` par un glob (`node --test test/**/*.test.mjs`) | tout nouveau test est exécuté | `wikilinkBoundary.test.mjs` utilise `puppeteer-core` : l'exclure ou le documenter |
| Mettre à jour [backlog.md](backlog.md) avec la section Forks de ce fichier | un état des lieux fiable | aucune |

### Lot 2. Alléger le paquet (environ 1,5 Mo, une journée)

| Action | Apporte | Contraint |
|---|---|---|
| Supprimer les cmaps PDF UTF8 et UTF32 | 410 Ko | un PDF qui référencerait une de ces cmaps hors spec afficherait du texte incorrect (à tester sur un jeu de PDF CJK) |
| `highlight.js/lib/common` et signature v11 `hljs.highlight(str, {language})` | 260 Ko | langages rares non colorés dans l'export |
| Redimensionner les icônes IA de Vditor | 150 à 180 Ko, 800 Ko de moins à parser | aucune |
| Minifier pdf.js (ou prendre les `.min.mjs` de pdfjs-dist) | 190 Ko | refaire le diff octet à octet de la mise à jour pdf.js, tester annotations et sauvegarde |
| Alias vite unique pour `jszip` ; dédoublonner KaTeX ; sous-ensemble Codicon ; `logo.png` à 256 px | environ 350 Ko cumulés | KaTeX devient chargé depuis `resource/` à l'exécution |
| Remplacer `iconv-lite` par `TextDecoder` (décodage) et une table inverse GBK (encodage) | 250 à 300 Ko, une dépendance en moins | le seul point délicat : encodage de noms zip et d'enregistrement CSV en GBK ; couvrir par les tests `test/archive` et `test/spreadsheet` |
| Filtrer `@codemirror/language-data` aux environ 65 langages mis en avant | 150 à 250 Ko et ouverture plus rapide | coloration absente pour les langages retirés |

### Lot 3. Performance à l'exécution

| Action | Apporte | Contraint |
|---|---|---|
| Envoyer des `Uint8Array` au lieu de `number[]` (Excel, Parquet, Xmind, Word) | moins de RAM et de CPU à chaque sauvegarde | aucune, l'hôte accepte les deux formes |
| N'injecter `iconConfig` que pour les routes zip et git history | environ 418 Ko en moins dans chaque HTML webview | aucune |
| Retirer `retainContextWhenHidden` pour PDF, EPUB, PSD, PPT, archives et Word en lecture seule | la RAM d'un onglet caché est libérée | perte de l'état (scroll, annulation) au retour sur l'onglet |
| Garde-fou CSV : au-delà d'environ 20 Mo, proposer l'éditeur texte ou une lecture par plages | évite un gel et un gonflement de 16 fois la taille | changement de comportement à documenter |
| Mettre en cache le module `7z-wasm` et exécuter 7z et rar dans un `worker_threads` | l'hôte d'extension ne gèle plus | refonte des handlers, à tester (mots de passe, encodages) |
| Ne relire le `.xlsx` que si `sortState` est présent, miniatures PowerPoint paresseuses, comparer mtime et taille avant de relire un Markdown | ouverture plus rapide, moins de lecture disque | risque faible, détection de conflit Markdown un peu moins fine |

### Lot 4. Suivi des forks et des mises à jour

| Action | Apporte | Contraint |
|---|---|---|
| Renovate (ou Dependabot si `bun.lock` est confirmé) sur `package.json`, avec une règle pour les `overrides` | les dépendances npm sont suivies sans effort | du bruit de PR à trier |
| Fichier `UPSTREAM.md` : source, version, commit ou URL de release, date et modifications locales de chaque composant copié (pdf.js, Vditor, Lute, Mermaid, KaTeX, `x-spreadsheet`, jar, `public/woff2_decompress_binding.js`) | la provenance est reconstituable sans fouiller l'historique | à tenir à jour à chaque mise à jour (une heure de mise en place) |
| Workflow GitHub hebdomadaire qui compare ce manifeste à l'amont (pdf.js, Mermaid, KaTeX, Vanessa219/vditor, Lute, Vineflower, branche `dev` de cweijan) et ouvre une issue | remplace les relevés manuels du backlog | un workflow à maintenir |
| Script `update-pdfjs` (téléchargement de la release, copie, vérification d'identité des fichiers hors extension) | la mise à jour la mieux isolée devient mécanique | aucune |
| Mermaid, KaTeX et plantuml-encoder en dépendances npm copiées au build dans `vditor/src/js` | traçabilité et mises à jour de patch faciles | une étape de build en plus |
| Vditor : script de diff entre `vditor/src` et le tarball npm de la dernière version, lancé à chaque release amont ; porter à la main les correctifs de sécurité | rester à jour sans fusion impossible (167 fichiers divergents) | travail manuel, mais le delta actuel est quasi nul |
| Reprendre les 3 correctifs de la branche `dev` de cweijan (environ 20 lignes) | dernier écart code avec l'amont | à tester dans un vrai VS Code |
| Lute : consigner sa provenance, ne le recompiler (GopherJS depuis le tag v1.7.8) que si un bug le justifie | évite un chantier coûteux | binaire toujours non reproductible |
| Écarter `patch-package` | rien à maintenir | aucun patch npm n'existe aujourd'hui |

### Lot 5. Architecture et maintenabilité (à planifier, effort plus élevé)

| Action | Apporte | Contraint |
|---|---|---|
| Types partagés des messages (`import type` des deux côtés), puis `Handler<Events>` générique, en commençant par git history | les erreurs de nom d'événement et de payload deviennent des erreurs de compilation, fin de la suppression silencieuse d'écouteur | effort moyen ; changer la sémantique de `Handler.on` peut révéler des appels qui s'appuyaient sur elle |
| Extraire un `AIPolishService` de `markdownEditorProvider.ts`, rafraîchir les modèles par défaut, stocker la clé API dans `SecretStorage`, ajouter un test du format de requête | provider plus lisible, clé mieux protégée | effort moyen ; la clé migre : prévoir la reprise de l'existant |
| Découper `GitHistoryView` et `Epub` en hooks (dossier `hooks/` existant) | fichiers relisibles, testables | effort élevé, risque de régression UI sans tests React |
| Faire lever une erreur aux shims `fs` (au lieu de valeurs plausibles), corriger `join` et `dirname`, unifier les trois détections du mode web | pas de comportement faux silencieux en version web | à tester sur vscode.dev |
| Ajouter les clés i18n manquantes avec un test de parité ; référencer `%clé%` dans `package.json` pour localiser les titres | interface localisée, régression détectée | travail de traduction sur 8 langues |
| Tests ciblés : parseur de log git (`commitService`), format de requête IA | couverture des zones sans test | coût de maintenance modéré |
| Ne pas toucher à `x-spreadsheet` sans besoin fonctionnel | évite un chantier à risque élevé (tiers de `src/`) | dette conservée |

### Lot 6. Décisions à trancher

1. **Fernflower vers Vineflower** pour le décompilateur Java : moteur maintenu contre un test de la ligne de commande et un jar à remplacer.
2. **`@cweijan/exceljs`** : le garder (un seul mainteneur, sources introuvables) ou revenir à `exceljs` 4.4.0 (bundles navigateur et correctifs à revérifier).
3. **`@eigenpal/docx-editor-*`** (deprecated) : surveiller, et chercher une alternative avant la prochaine rupture.
4. **`pdf-lib`** (abandonné, utilisé seulement pour les signets) : le garder, passer au fork `@cantoo/pdf-lib`, ou supprimer les signets de l'export.
5. **Identité de l'extension** (éditeur `cweijan`) : déjà listée dans `backlog.md`, une mise à jour de la marketplace peut écraser la version locale.
6. **Fonction IA** : la conserver et la durcir, ou la retirer pour alléger Vditor (environ 1 335 lignes) et le provider.
7. **Build web** (96 Ko compressés) : à garder seulement si vscode.dev compte.

## 5. Ordre conseillé

1. Lot 1 (hygiène, bun, CI) : prépare le terrain, aucun risque fonctionnel.
2. Lot 4, première moitié (`UPSTREAM.md`, Renovate) : peu coûteux et protège tout le reste.
3. Lot 2 (paquet) : gains visibles et mesurables, à valider par un nouveau `.vsix`.
4. Lot 3 (performance) en commençant par `Uint8Array`, `iconConfig` et le garde-fou CSV.
5. Lot 5 (architecture) par petits pas, d'abord le typage des messages.
6. Lot 6 : décisions au fil de l'eau.

## 6. Limites de cet audit

- Aucune mesure dans un vrai VS Code : le temps d'ouverture réel, la RAM par webview et le tas hôte lors d'un gros 7z ne sont pas mesurés.
- Les gains de taille viennent de mesures `esbuild` et `gzip` sur copie, pas du build `vite` complet.
- Les exports inutilisés viennent de `knip` et de recherches de noms, pas d'une analyse de flux.
- Le bundle web n'a pas été construit : les points sur les shims sont lus dans le code.
- Le graphe porte sur `src/` seulement (pas `vditor/`, `resource/` ni `test/`).
- Les compatibilités de bun (overrides, build, tests, packaging) sont à valider avant adoption : seule la résolution du lockfile a été testée.

## 7. Avancement

### Lot 1 (15 décembre 2026), appliqué, non commité

- bun adopté : `bun.lock` régénéré (789 paquets installés), `package-lock.json` et `.npmrc` supprimés, `bun.lock` retiré de `.gitignore`, `vscode:prepublish` en `bun run build`, README (en, cn, tw) en `bun`, CI en `bun install --frozen-lockfile`. `vsce package` fonctionne sous bun (12,69 Mo contre 12,08 Mo pour l'ancien paquet : pdf.js 6.5 non minifié, pas de régression de contenu). Les `overrides` sont bien appliqués. Trois `postinstall` sont bloqués par bun (`@vscode/vsce-sign`, `core-js`, `es5-ext`), sans effet sur le build ni le packaging.
- CI : `typecheck` ajouté, `import-x/no-cycle` activé avec `eslint-import-resolver-typescript` (nouvelle devDependency, détection vérifiée sur un cycle de test, aucun cycle réel détecté).
- Tests : `npm test` utilise un glob (88 tests, comme avant). Le test qui lance Chrome est renommé `wikilinkBoundary.browser.mjs` et lancé par `bun run test:browser` (avec `CHROME_PATH`).
- Fichiers morts supprimés : `ai-i18n.js`, `getIcon.ts`, `themePickerFloatingPanel.ts`, `excelJs_performance_test.js`, la clé nls `ext.markdown.wikilinkNotFound` (10 fichiers).
- `backlog.md` : section forks remise à l'état réel.

### Retrait du code Sponsor (15 décembre 2026), appliqué

Retirés : `Sponsor` et `SponsorBar` (tsx et less), leurs 14 usages et les conteneurs de pied de page qui ne servaient qu'à eux (`.word-sponsor-footer`, `.svg-viewer__sponsor-footer`, portail de la barre inférieure d'Excel, `corner-actions` de Parquet, blocs `sider-bottom`), le hook `useVscodeSponsorDark`, les variables `--sponsor-*`, les handlers hôte `openSponsor` et `sponsorClick`, `resource/sponsor/`.

Deux changements de mise en page : la barre inférieure de git history n'est plus rendue sans commit (elle montrait une bande vide pendant le chargement), et les bandes vides de Word (32 px) et SVG (40 px) disparaissent. Comparé dans un VS Code isolé (Xvfb, paquet avant et après) : pour le SVG, la bande vide sous les boutons Copy, Export et Export PNG existait bien avant et n'existe plus après. Les autres vues n'ont été vérifiées que par typecheck, lint, tests et build : les captures de Word, Excel et zip sont tombées sur l'éditeur texte du harnais (sans association explicite) et n'ont pas été comparées avant et après.

Non touché : le bouton « À propos » de la barre d'outils de Vditor (`SponsorPanel.ts`, `Options.ts:71`), choix de produit à trancher séparément.

### Lot 2 (15 décembre 2026), appliqué partiellement, non commité

Paquet de référence : 12 684 801 octets (build de la branche `perf/package-size` au départ, pdf.js 6.5 non minifié). Après les actions faites : 11 780 066 octets, soit 905 Ko de moins (7,1 %). Le gain est mesuré sur le `.vsix` après chaque action (`vsce package --no-dependencies`), avec à chaque fois typecheck, eslint, tests et build verts.

| Action | État | Gain `.vsix` | Vérifications |
|---|---|---|---|
| 1. Icônes de fournisseurs IA | faite | 117 Ko | 10 `.ico` volumineux (anthropic, azure, baidu, cohere, deepseek, groq, huggingface, moonshot, nvidia, perplexity) convertis en PNG 48x48 (affichées à 16 et 20 px), imports de `providerIcons.ts` adaptés, comparaison visuelle avant et après, `index.min.js` de Vditor contient les PNG en base64 |
| 2. `logo.png` | faite | 75 Ko | 433x414 réduit à 240x229 (130 Ko vers 55 Ko), sans quantification (elle créait des bandes dans le dégradé), `vsce` accepte l'icône |
| 3. `highlight.js` | faite | 265 Ko | `hljs.highlight(str, { language: lang })`, entrée externe `lib/common.js` (`libEntries` dans `build.ts`), bundle de 1,09 Mo à 177 Ko. Test de fumée sur 29 langages : sortie identique à l'ancien bundle, sauf `dockerfile` (absent de `common`, retombe sur le texte échappé non coloré, comme toute langue inconnue). Les avertissements de dépréciation disparaissent |
| 4. cmaps PDF UTF8 et UTF32 | ignorée | 0 | `BUILT_IN_CMAPS` de `pdf.worker.mjs` (ligne 11043) liste ces 25 fichiers : un PDF qui nomme `UniJIS-UTF8-H` ou équivalent les charge (`createBuiltInCMap`), les supprimer ferait échouer le rendu du texte. Supprimer aussi les noms de la liste romprait la propriété « identique à l'amont » de pdf.js. La condition posée (fichiers absents de la liste de pdf.js) n'est remplie par aucun fichier |
| 5. Alias `jszip` unique | faite | 28 Ko | deux alias dans `resolve.alias` de `vite.config.ts` : `jszip/dist/jszip` (importé tel quel par `epubjs`, un alias `jszip` seul le casserait) et `jszip`. Le chunk Epub n'embarque plus sa copie, `out/webview/assets` perd 97 Ko bruts. Les deux autres occurrences de « Corrupted zip » appartiennent à d'autres bibliothèques (`@mind-elixir/import-xmind`, `@eigenpal/docx-editor`) |
| 6. KaTeX dédoublonné | faite | 77 Ko | [markdown-it-katex.js](src/service/markdown/ext/markdown-it-katex.js) charge l'UMD de `resource/markdown/dist/js/katex/katex.min.js` avec le même chemin relatif à `__dirname` que celui déjà utilisé pour `katex.min.css` et mermaid dans `markdown-pdf.js`. `katex` retiré des externes de `build.ts` et de `package.json`. Le module n'est pas dans le build web (shim de l'export). Vérifié : bundle du plugin dans `out/`, rendu de `$x^2$` et d'un bloc `$$\frac{a}{b}$$`, fichier présent dans le `.vsix` |
| 7. Sous-ensemble Codicon | ignorée | 0 | les noms d'icônes sont construits dynamiquement (`codicon-${icon}` dans x-spreadsheet, git history, Parquet), donc la liste exacte ne peut pas être établie par recherche textuelle, et `fonttools` n'est pas installé. Le woff2 supposerait de réécrire l'URL dans le CSS de `@vscode/codicons` et dans la copie base64 de Vditor, pour un gain de quelques dizaines de Ko |
| 8. `iconv-lite` remplacé | faite | 342 Ko | `extension.js` perd 494 Ko bruts (1 780 à 1 286 Ko), le chunk Excel 273 Ko. Décodage par `TextDecoder` (zip, 7z, git, CSV). Encodage par [legacyEncoding.ts](src/common/legacyEncoding.ts) : table inverse construite à la demande depuis le `TextDecoder` de la même étiquette. Tests : [legacyEncoding.test.mjs](test/common/legacyEncoding.test.mjs) (vecteurs fixes, aller-retour de toutes les séquences GBK, comparaison à `iconv-lite` sur tous les caractères du BMP) et [zipGbkNames.test.mjs](test/archive/zipGbkNames.test.mjs) (noms GBK écrits puis relus par `ZipArchive`). `iconv-lite` n'est plus une dépendance directe mais reste installé en 0.6.3 via `less` (optionnel), la comparaison est sautée s'il disparaît |
| 9. Filtre `@codemirror/language-data` | ignorée | 0 | le gain mesuré est d'environ 390 Ko bruts (135 Ko compressés), mais `language-data` n'est pas tree-shakable : il faudrait soit recopier à la main les métadonnées et chargeurs de 62 langages, soit un plugin de build qui lit le `dist` de la bibliothèque et la liste TypeScript des langages. Dans les deux cas, l'équivalence du chargement n'est pas démontrable sans navigateur |

Écart connu de l'action 8 : 37 caractères rares de la table cp936 d'`iconv-lite` (zone d'usage privé U+E78D à U+E864 et U+E7C7, qui valent des signes verticaux et des idéogrammes de l'extension GBK) sont encodés vers leur équivalent Unicode standard par la table WHATWG, dans les deux sens (18 séquences de deux octets sont aussi décodées différemment). Pour un nom de zip, ces caractères deviennent `?` au lieu d'un code privé ; pour un CSV GBK, le fichier retombe sur UTF-8 avec BOM (comportement existant pour tout caractère non représentable), sans perte de données.

Reste à faire :
- action 9 si le gain de 135 Ko justifie un plugin de build ou une table locale ;
- action 7 avec un inventaire fiable des icônes ou un passage en woff2 ;
- décision sur la minification de pdf.js (hors lot) ;
- vérifié dans un VS Code isolé (Xvfb, paquet du lot 2, associations d'éditeur explicites) : onglet Epub (alias `jszip`, chapitre rendu), CSV GBK avec la locale `zh-cn` (texte chinois décodé par `TextDecoder` dans Electron) et vue zip (liste des entrées, sans bloc Sponsor). Non vérifié : zip à noms GBK, export PDF et HTML Markdown (coloration, KaTeX), `TextDecoder` avec `big5` et `shift_jis`, icônes de la boîte de dialogue IA de Vditor.

### Lot 3 (15 décembre 2026), appliqué sauf `retainContextWhenHidden`, non commité

Branche `perf/runtime`. Le retrait de `retainContextWhenHidden` est écarté à la demande (l'état des onglets cachés est conservé).

| Action | État | Détail et vérifications |
|---|---|---|
| `Uint8Array` à la place de `number[]` | faite | envois de sauvegarde de Word, Excel (xlsx, xls, ods, csv, save as), Parquet et Xmind, et réponse `saveAs` de l'hôte en lecture seule. L'hôte garde `new Uint8Array(content)`, qui accepte les deux formes. Vérifié dans un VS Code isolé : une cellule modifiée dans un xlsx puis Ctrl+S, le fichier sur disque est un zip valide qui contient la nouvelle valeur. Non vérifié individuellement : Word, Parquet, Xmind, csv (même mécanisme) |
| `iconConfig` réservé à `zip` et `gitHistory` | faite | [reactApp.ts](src/common/reactApp.ts). Seuls `compress/FileTypeIcon` et `CommitDetailFileView` lisent les cartes d'icônes. Vérifié : les icônes de fichiers s'affichent toujours dans les vues 7z et rar |
| Garde-fou CSV | fait | au-delà de 20 Mo, une boîte de dialogue propose l'éditeur texte (action principale, `editInVSCode`) ou « Ouvrir quand même », textes dans les 5 locales du tableur. Vérifié avec un CSV de 26 Mo |
| 7z et rar dans un `worker_threads` | fait | [archiveWorker.ts](src/service/compress/archiveWorker.ts) (second point d'entrée esbuild, `out/archiveWorker.js`) et [archiveWorkerClient.ts](src/service/compress/archiveWorkerClient.ts). Le worker compile `7zz.wasm` une fois (`instantiateWasm`), puis chaque appel ne fait qu'instancier : 78 ms pour le premier appel, 4 à 6 ms ensuite. Il s'arrête après 30 s d'inactivité. Pour le rar, l'extracteur n'est plus conservé dans l'hôte : chaque listage ou extraction relit l'archive dans le worker (octets transmis seulement hors schéma `file`). `resolveContainedPath` est déplacée dans [containedPath.ts](src/service/compress/containedPath.ts) pour ne pas importer `vscode` dans le worker. Vérifié : listage, extraction et erreur d'un 7z réel, listage et extraction d'un rar construit à la main, ouverture des deux dans le VS Code isolé. Non vérifié : archives avec mot de passe, noms dans un autre encodage |
| `sortState` du xlsx | fait | le zip n'est plus relu ni décompressé que pour les feuilles qui ont un `autoFilter` (la valeur de tri n'est utilisée que dans ce cas) |
| Miniatures PowerPoint | faites | rendues à la demande quand elles approchent de la zone visible (`IntersectionObserver`), les rendus du viewer sont sérialisés et l'index courant est suivi à part (un rendu de miniature déplace le viewer). Vérifié sur un deck de 40 diapositives : navigation au clic, flèches et défilement de la liste |
| Markdown : relecture conditionnelle | faite | `fileChange` compare `mtime` et taille à ceux de la dernière lecture avant de relire le fichier. Non vérifié dans un VS Code (le test d'une modification externe n'a pas été fait) |

Découverte hors lot : le viewer PowerPoint ne s'ouvrait pas du tout dans le paquet de départ (`Could not resolve "chart.js/auto" imported by "pptxviewjs"`, chunk vide, même erreur dans l'ancien `.vsix`). `chart.js` avait été retirée de `package.json` par le commit 02299f7. Rajoutée en dépendance (`^4.6.3`) : le chunk PowerPoint passe de 666 Ko à 1 109 Ko bruts et le `.vsix` de 11 780 066 à 11 930 612 octets (+150 Ko). Les autres actions du lot n'ont pas de gain de taille, leur effet porte sur la RAM, le CPU et le gel de l'hôte, non mesurés. À trancher : garder `chart.js` ou retirer le support des graphiques PowerPoint.

### Lot 4 (16 décembre 2026), appliqué, non commité

Branche `chore/upstream-tracking`, issue de `perf/runtime`.

| Action | État | Détail et vérifications |
|---|---|---|
| Renovate | faite | [renovate.json](renovate.json) : passage hebdomadaire, mineures et correctifs de développement groupés, PR et étiquette à part pour les `overrides`, étiquette `copied-asset` pour `mermaid` et `katex`, `@types/vscode` exclu (il doit suivre `engines.vscode`). Configuration validée par `renovate-config-validator`. Renovate gère `bun.lock`. L'application GitHub Renovate reste à installer sur le dépôt |
| `UPSTREAM.md` | fait | [UPSTREAM.md](UPSTREAM.md) : tableau (embarqué, amont examiné, source, écart) et une section par composant, avec dates, fichiers locaux, omissions volontaires et marche à suivre. Lu par le script de veille |
| Workflow de veille | fait | [upstream.yml](.github/workflows/upstream.yml) chaque lundi : `scripts/check-upstream.mjs` compare pdf.js, Vditor, Lute, Mermaid, KaTeX, Vineflower, SheetJS et la branche `dev` de cweijan, ouvre ou met à jour une issue `upstream`, la ferme quand le tableau est à jour. Les deux cas ont été simulés (version en retard, tête de `dev` en retard). Non exécuté dans GitHub Actions. Les issues doivent être activées sur le dépôt (désactivées par défaut sur un fork) |
| `update-pdfjs` | fait | [scripts/update-pdfjs.mjs](scripts/update-pdfjs.mjs) : télécharge la release, remplace les fichiers déjà présents, signale les absents et les nouveaux, laisse `extension.*` et `locale.json`. `--check` vérifie l'identité : 0 écart sur 6.5.438 (a retrouvé les omissions volontaires : wasm QuickJS, replis, 4 images non référencées). Essai de mise à jour vers 6.4.299 puis retour par `git restore` |
| Diff de Vditor | fait | [scripts/diff-vditor.mjs](scripts/diff-vditor.mjs) : rejoue le delta amont sur `vditor/src` avec `git merge-file`, sans rien écrire. Sur 4.0.0 vers 4.0.1 : 9 fichiers, tous examinés (`inlineMath` bloquée par Lute, blockquotes et callouts non repris, 3 fichiers de méthodes statiques inutilisés). Les décisions sont dans UPSTREAM.md |
| Mermaid et KaTeX en npm | fait | `mermaid` 11.17.2 et `katex` 0.19.1 en devDependencies, copiés par [vditor/vite.config.ts](vditor/vite.config.ts) dans `dist/js`. Les 24 fichiers de `vditor/src/js/mermaid` et `katex` sont supprimés (3,9 Mo de sources). `resource/markdown/dist/js` est identique octet à octet à celui d'avant, le `.vsix` fait 11 930 726 octets (+114 octets). Coût : une centaine de paquets de plus à l'installation (dépendances de Mermaid) |
| plantuml-encoder | écartée | la copie de Vditor et le paquet npm 1.4.0 donnent des sorties différentes sur les mêmes textes : pas un remplacement direct, 29 Ko seulement. Consignée dans UPSTREAM.md |
| Correctifs de la branche `dev` | faits | titre d'image synchronisé par un effet ([Image.tsx](src/react/view/image/Image.tsx)), clic sur une iframe hors de l'éditeur HTML ([htmlInlineEditor.ts](vditor/src/ts/htmlInline/htmlInlineEditor.ts)), `pointer-events` des iframes ([_obsidian.less](vditor/src/assets/less/_obsidian.less)). Node 22 en CI déjà en place. Non vérifiés dans un VS Code |
| Lute | provenance seule | consignée dans UPSTREAM.md (1.7.3, go1.17.13 ; Vditor 4.0.1 livre la 1.7.6, l'amont est en 1.7.8). Pas de recompilation |
| `patch-package` | écarté | aucun correctif npm |

Vérifications : `typecheck`, eslint, 95 tests et build de production verts, paquet sans `UPSTREAM.md`, `renovate.json` ni `scripts/`.

Reste à faire :
- installer Renovate sur le dépôt et activer les issues ;
- Lute 1.7.8 (puis `inlineMath`) si le besoin apparaît ;
- tester les trois correctifs de `dev` dans un VS Code.


### Lot 5 (16 décembre 2026), appliqué, non commité

Branche `refactor/architecture`, issue de `main`. Rien n'est commité ni poussé. `x-spreadsheet` n'est pas touché.

| Action | État | Détail et vérifications |
|---|---|---|
| Types de messages partagés et `Handler<In, Out>` générique | faite pour git history | [messageTypes.ts](src/common/messageTypes.ts) (`EventMap`, `EmitArgs`). [handler.ts](src/common/handler.ts) : `on` et `emit` sont typés par deux tables d'événements, `on` n'écarte plus le premier écouteur ; le défaut reste permissif (`Handler` sans paramètre), donc les autres vues ne changent pas. [messages.ts](src/gitHistory/types/messages.ts) décrit désormais `GitHistoryExtensionEvents` et `GitHistoryWebviewEvents` comme des tables (elles n'étaient utilisées nulle part) ; `PanelHandler`, `messageRouter` et le webview ([gitHistoryHandler.ts](src/react/view/gitHistory/util/gitHistoryHandler.ts)) les emploient. Les types dupliqués de [react/view/gitHistory/types.ts](src/react/view/gitHistory/types.ts) sont dérivés de ceux de l'hôte (`Writable<T>`). Vérifié : une faute de nom d'événement (`fetchh`) ou de champ (`eror`) échoue au typecheck. Non fait : les autres vues (Excel, Word, Markdown, etc.) restent sur le `Handler` permissif |
| Suppression silencieuse du premier écouteur | faite, effets à connaître | Appelants qui s'appuyaient sur le remplacement, relevés avant le changement : 1) `fileChange` des images, où `handleImage` remplaçait le `reload` de `handleCommonEvent` : option `skipReload` ajoutée à `handleCommonEvent` et passée par [officeViewerProvider.ts](src/provider/officeViewerProvider.ts) pour les images. 2) `developerTool` inscrit deux fois dans [markdownEditorProvider.ts](src/provider/markdownEditorProvider.ts) : la copie en double est retirée (sinon l'outil se serait ouvert puis refermé). 3) `dispose` des visionneuses d'archives, où `handlerCommonDecompress` remplaçait celui de `handleCommonEvent` : les deux s'exécutent maintenant, ce qui nettoie enfin `answerRequest`, `fileSaveTimes` et `unsavedViewers` (correction d'un défaut latent, aucun code touché). `init` était déjà exempté. Les deux handlers côté webview ([vscode.ts](src/react/util/vscode.ts), [resource/markdown/index.js](resource/markdown/index.js)) gardent un seul écouteur par événement, par conception. Non vérifié dans un VS Code : l'ouverture d'une image et la fermeture d'une archive |
| `AIPolishService` | faite | [aiPolishService.ts](src/service/ai/aiPolishService.ts) et [polishPrompt.ts](src/service/ai/polishPrompt.ts) (environ 130 lignes sorties du provider, 640 lignes avant, 520 après ; `vscode.lm` n'est plus casté en `any`). Clé API dans `SecretStorage` (préfixe `vscode-office.aiKey.`), échangée avec la webview par `aiKeyStore`, `aiKeyRemove`, `aiKeyLoad` et la réponse `aiKeyReply` (identifiant de requête). Côté Vditor : [aiKeyStore.ts](vditor/src/ts/util/aiKeyStore.ts) migre les clés du `localStorage` vers `SecretStorage` et ne les efface qu'après accusé de réception de l'hôte. Modèle par défaut Anthropic `claude-sonnet-5-5` ; Gemini passe à `gemini-2.5-flash` (`gemini-1.5-flash` est retiré) ; OpenAI (`gpt-4o`) et Ollama (`llama3.2`) inchangés faute d'identifiants plus récents que je puisse garantir. Tests : [customAIClient.test.mjs](test/ai/customAIClient.test.mjs) (format de requête par fournisseur, erreur HTTP, prompt) et [aiKeyStore.test.mjs](test/ai/aiKeyStore.test.mjs) (migration conditionnée à l'accusé). Non vérifié : le pont webview/hôte et la migration dans un vrai Vditor, le streaming réel des fournisseurs |
| Défauts de la fonction IA | faite | `?alt=sse` ajouté à l'URL de streaming Gemini et `/v1beta` ajouté à tout hôte sans segment de version (2 tests) ; `aiPolishResult`, sans écouteur, remplacé par `aiPolishEnd` quand l'URL est absente ou l'IA de VS Code indisponible (la boîte de dialogue ne reste plus en attente) ; en édition d'un modèle, « Enregistrer » est ignoré tant que la clé n'est pas chargée ; les clés d'API ne sont plus écrites dans `~/.vscode-office-viewer.json` (retirées à la sérialisation, donc purgées dès la prochaine synchronisation, que la migration déclenche). Non vérifié dans un VS Code ni contre l'API Gemini réelle |
| Découpage de `GitHistoryView` et `Epub` | partielle | `GitHistory.tsx` passe de 1 689 à 1 614 lignes et de 48 à 32 `useState`, grâce à cinq hooks : [useCommitSelection](src/react/view/gitHistory/hooks/useCommitSelection.ts), [useCommitDetailsState](src/react/view/gitHistory/hooks/useCommitDetailsState.ts), [useFindState](src/react/view/gitHistory/hooks/useFindState.ts), [useToolbarPromptState](src/react/view/gitHistory/hooks/useToolbarPromptState.ts) et [useRepoSettings](src/react/view/gitHistory/hooks/useRepoSettings.ts) (réglages, valeurs de pull, mise en page, formulaire de remotes). 14 avertissements `react-hooks/exhaustive-deps` ont été résolus en ajoutant les setters stables aux dépendances. `Epub.tsx` passe d'environ 650 à 410 lignes avec [useEpubSettings](src/react/view/epub/hooks/useEpubSettings.ts), [useEpubSearch](src/react/view/epub/hooks/useEpubSearch.ts) et [useEpubReader](src/react/view/epub/hooks/useEpubReader.ts). Aucun changement voulu de comportement. Non découpés : l'énorme effet `handler.on(...)` de `GitHistoryView` (environ 250 lignes) et ses callbacks de chargement, trop liés par des refs. Non vérifié : aucun rendu, ni dans un VS Code ni par test React (il n'y en a pas) ; seuls typecheck, eslint et build le couvrent. Un comparatif du DOM avant et après avec un faux `acquireVsCodeApi` reste possible |
| Shims web `fs` et `path` | faite | [fs.ts](src/shims/fs.ts) : `existsSync`, `readdirSync` et `lstatSync` lèvent une erreur explicite (comme les autres), `promises` complété. [path.ts](src/shims/path.ts) : `join` et `dirname` gardent le `/` initial. Détection du mode web unifiée dans [extensionHost.ts](src/common/extensionHost.ts) : `isWebExtensionHost()` (pas de Node) et le nouveau `isWebUI()` (interface dans un navigateur, hôte Node possible, par exemple code-server) remplacent `isWeb` de `MarkdownEditorProvider` et les trois lectures de `uiKind`. Test : [webPathShim.test.mjs](test/common/webPathShim.test.mjs), comparaison avec `node:path` |
| Vérification préalable des appels aux shims | faite, constat corrigé | un bundle web de sonde (esbuild avec métafichier) montre que seuls `workspaceFs.ts` (protégé par `isWebExtensionHost()`) et `markdownService.ts` importent `fs`. Le constat du 2.4 « aucun appel n'est touché » était faux : `exportMarkdown`, accessible depuis l'éditeur Markdown web, appelait `existsSync` et `readdirSync` (recherche de Chromium) et obtenait `false`. Il lève maintenant `Markdown export is not available in the web extension host.` dès l'entrée. Les autres appelants passent par `loadClipboardImage`, dont la commande `office.markdown.paste` n'est pas enregistrée dans l'entrée web |
| Doublon d'enregistrement de commandes (`extension.ts` et `extension.web.ts`) | non faite | 3 commandes et 2 éditeurs Markdown restent dupliqués : une factorisation ne vaut pas le risque pour une trentaine de lignes |
| Clés i18n manquantes et test de parité | faite | [parity.test.mjs](test/i18n/parity.test.mjs) (19 tests) : pour les 9 langues, clés React identiques à `en.ts` et clés de `package.nls.<langue>.json` identiques à `package.nls.json` ; toute référence `%clé%` de `package.json` existe dans la base. Ajoutés : `ext.viewer.changedOnDisk` et `ext.viewer.reload` dans 8 langues, 9 clés React `parquet.*` dans 8 langues (l'audit en comptait 8) |
| `%clé%` dans `package.json` | faite | 46 chaînes localisables (description, 9 titres de commandes, 7 éditeurs, 4 titres de sections, 25 réglages) pointent vers des clés `manifest.*`, ajoutées en anglais à `package.nls.json` et traduites dans les 9 autres fichiers. Les noms propres (`displayName` « Office Viewer ») restent en dur. Traductions de ma main, non relues par un locuteur natif. Vérifié : `vsce package --no-dependencies` produit le `.vsix` (1 759 fichiers, 11,4 Mo) dans un dossier hors dépôt. Non vérifié : l'affichage réel des titres dans un VS Code réglé sur une autre langue |
| Tests ciblés | faite | [commitService.test.mjs](test/gitHistory/commitService.test.mjs) (7 tests, faux exécuteur) : lignes de log, parents, refs, étiquettes annotées, distantes, CRLF, dépassement de `maxCommits`, ligne parasite, stash, détails avec renommage, binaire et corps contenant le séparateur, commit racine. Format de requête IA : voir plus haut |
| `x-spreadsheet` | non touché | |

Vérifications finales : `bun run typecheck` 0 erreur, `npx eslint "src/**/*.{ts,tsx}"` sans avertissement, `bun run test` 133 tests passés (95 au départ), `bun run build` sans erreur. Fichiers créés : 18 (hooks, types, services IA, `aiKeyStore.ts`, tests). Aucun fichier supprimé.

Points non vérifiés :
- le bundle web ne peut pas être testé sur vscode.dev depuis ici : seuls la construction de la sonde et les tests des shims l'appuient ;
- aucun test dans un VS Code réel (ouverture d'images et d'archives après le changement de `Handler.on`, interface git history et EPUB après découpage, pont de clé IA et migration) ;
- les traductions des 46 chaînes du manifeste et des clés ajoutées ne sont pas relues.

Reste à faire :
- terminer le découpage de `GitHistoryView` (effet `handler.on`, callbacks de chargement) et ajouter un test de rendu ;
- étendre `Handler<In, Out>` aux autres vues ;
- corriger les défauts de Gemini listés plus haut, et savoir si les modèles par défaut d'OpenAI et d'Ollama doivent suivre ;
- factoriser l'enregistrement de commandes commun à `extension.ts` et `extension.web.ts` si cela devient gênant ;
- tester dans un VS Code (y compris dans une autre langue) puis commiter.

### Lot 6, points 1 à 4 (16 décembre 2026), appliqué, non commité

Branche `chore/dependency-updates`, issue de `refactor/architecture`. Vérifications : `typecheck`, eslint, 136 tests et build verts. Paquet : 12 493 837 octets contre 11 950 985 pour la référence construite à froid depuis `HEAD` (+543 Ko).

| Point | Décision | Détail et vérifications |
|---|---|---|
| 1. Fernflower vers Vineflower | fait | Jar `vineflower-1.12.0-slim.jar` de Maven Central (SHA-1 vérifié), reconditionné sans compression. Même classe principale et mêmes arguments : [javaDecompilerProvider.ts](src/provider/javaDecompilerProvider.ts) n'a changé que pour reformuler l'erreur sur Java inférieur à 17 (Vineflower 1.11 et plus l'exige, Fernflower tournait en Java 8). Comparé sur un `.class` Java 21 (record, interface scellée, `switch` à motifs, `yield`, motif `instanceof`) : Fernflower laisse `typeSwitch<invokedynamic>`, Vineflower reconstruit le `switch` et les `yield`. Un `.class` Java 8 est décompilé sans régression. Coût : +456 Ko dans le `.vsix` (le moteur est plus gros, 2,8 Mo décompressés contre 1,4 Mo ; un jar compressé tel quel aurait coûté 200 Ko de plus). Non vérifié : Java 17 ou moins sur le `PATH` (seul JDK 25 disponible ici), ouverture d'un `.class` dans un VS Code |
| 2. `@cweijan/exceljs` | remplacé | `devextreme-exceljs-fork` 6.0.0 (DevExpress, MIT, sources publiques, 5 versions en 2026). Alternatives écartées : `exceljs-community` (un mainteneur, créé en août 2026), `exceljs-hardened` (patchs de sécurité sur 4.4.0, ne suit pas l'amont), `@protobi/exceljs` (dernière version en mai), exceljs 4.4.0 (aucune version depuis 2023). Les 18 tests aller-retour de `test/spreadsheet` passent avec le nouveau paquet, ainsi que typecheck et build ; chunk Excel +122 Ko bruts, +32 Ko dans le `.vsix`. Non vérifié : l'éditeur Excel dans un VS Code (images, validations, protection de feuille, mises en forme conditionnelles) |
| 3. `@eigenpal/docx-editor-*` | gardé, suivi | Le `deprecated` est un changement de scope : le successeur est `@docx-editor.dev/react` 2.45.1 (mêmes auteurs, Apache-2.0, actif). Il ne convient pas : API réécrite, 14 Mo de moteur, et commentaires et suivi des modifications passent dans `@docx-editor.dev/pro` (licence commerciale), alors que [Word.tsx](src/react/view/word/Word.tsx) s'appuie sur la barre de commentaires. BetterOffice (38 Mo de wasm), SuperDoc (AGPL) et docx4j-editor (GPL) sont écartés. La veille hebdomadaire suit désormais `@docx-editor.dev/react` (ligne « Éditeur Word » de UPSTREAM.md). À rouvrir si la version gratuite couvre les commentaires ou si 1.9.0 casse |
| 4. `pdf-lib` | remplacé | `@cantoo/pdf-lib` 2.11.1 (fork maintenu, MIT, API conservée). [outline.js](src/service/markdown/outline.js) et `build.ts` adaptés. Nouveau test [outlinePdf.test.mjs](test/markdown/outlinePdf.test.mjs) (signets imbriqués et ancres encodées, absence de table des matières) : même plan que l'ancienne bibliothèque sur le même PDF. Coût : +55 Ko dans le `.vsix`. Non vérifié : un export PDF complet dans un VS Code |

Reste à faire :
- essayer dans un VS Code l'éditeur Excel, l'export PDF avec signets et l'ouverture d'un `.class` ;
- tester Vineflower avec Java 17 sur le `PATH` ;
- tout n'est pas commité.
