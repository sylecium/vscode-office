# Reste à faire

État au 25 novembre 2026. Ce fichier est exclu du paquet de l'extension (`.vscodeignore`).

## Dépendances

`npm audit` est vide en 4.3.5. `@mind-elixir/import-xmind` 1.0.8 compile encore son propre parseur XML. L'import XMind l'appelle avec `stopNodes` vide, donc le chemin de l'avis ne part pas. Aucune version publiée ne remplace cette copie.

## Suivi des composants forkés ou copiés

Aucun n'a de suivi automatique des versions amont (relevé au 15 décembre 2026). Le détail, les écarts et la stratégie proposée sont dans [audit.md](audit.md).

- Visionneuse PDF ([resource/pdf/](resource/pdf)) : pdf.js 6.5.438, identique à l'amont hors `extension.js` et `extension.css`.
- Vditor ([vditor/src](vditor/src)) : base 4.0.0 modifiée localement (167 fichiers). Amont en 4.0.1, seul `inlineMath` reste à porter. Le moteur Lute (`vditor/src/js/lute`) est un binaire 1.7.3 non reproductible, l'amont est en 1.7.8.
- `@cweijan/exceljs` 5.0.3 : fork d'exceljs (amont 4.4.0), sources introuvables.
- `xlsx` vient d'un tarball du CDN de SheetJS, que le gestionnaire de paquets ne met pas à jour.
- `html-to-docx` 2.0.0 est une dépendance directe (le fork `vscode-html-to-docx` a disparu).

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
