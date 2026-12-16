# Reste à faire

État au 25 novembre 2026. Ce fichier est exclu du paquet de l'extension (`.vscodeignore`).

## Dépendances

`npm audit` est vide en 4.3.5. `@mind-elixir/import-xmind` 1.0.8 compile encore son propre parseur XML. L'import XMind l'appelle avec `stopNodes` vide, donc le chemin de l'avis ne part pas. Aucune version publiée ne remplace cette copie.

## Suivi des composants forkés ou copiés

La provenance, les écarts locaux et la marche à suivre de chaque composant sont dans [UPSTREAM.md](UPSTREAM.md). Un workflow hebdomadaire ([upstream.yml](.github/workflows/upstream.yml)) ouvre une issue quand l'amont publie une version que ce fichier ne dit pas avoir examinée. Les dépendances npm sont suivies par Renovate ([renovate.json](renovate.json)).

Reste à faire, hors outillage :

- Vditor : l'option `inlineMath` de 4.0.1 attend une mise à jour de Lute (1.7.3 n'a pas `SetInlineMath`).
- Éditeur Word : `@eigenpal/docx-editor-react` 1.9.0 est abandonné (successeur `@docx-editor.dev/react` 2.x, revue réservée à l'offre Pro). Voir UPSTREAM.md.
- Essayer l'éditeur Excel (`devextreme-exceljs-fork`) et l'export PDF avec signets dans un VS Code.

## Décisions à prendre

- Identité de l'extension : l'éditeur `cweijan` et la version 4.3.0 sont conservés. Une mise à jour de la marketplace peut donc écraser la version locale. En attendant, désactiver la mise à jour automatique de l'extension, ou changer d'éditeur et de version.
- CSP de l'éditeur Markdown : non ajoutée, à cause du risque de casser l'éditeur (images à chemin absolu, scripts intégrés). À traiter avec des tests d'interface.

## Défauts connus

Présents avant les correctifs de novembre 2026 :

- `Excel.tsx` : un avertissement de lint sur les dépendances d'un `useEffect` (`handleAutoFitColumns`).

Signalés par une analyse automatique, non vérifiés :

- Les images EMF ou WMF d'un `.xlsx` sont réécrites avec l'extension `.png`.
- Les écouteurs `window` de la vue Excel s'accumulent à chaque rechargement.
- Les `.xlsx` enregistrés ne sont pas compressés.
- Annuler « Enregistrer sous » grise le bouton Enregistrer.

## À vérifier à la main

- Éditeur Markdown : coller, ouvrir un lien web ou e-mail, insérer une image.
- Visionneuses EPUB et XMind (`@xmldom/xmldom` et `ag-psd` ont été mis à jour ; seul le PSD a été testé à l'écran).
- Confirmation avant d'écraser un `.xls` ou un `.ods`.
- Bouton de changement d'éditeur sur un CSV.
- Export Markdown lancé depuis Cursor (testé seulement hors de l'éditeur).
- Version web de l'extension.
- Intégration continue sur GitHub avec Bun (Node 22 pour `vite` et `vsce`).
