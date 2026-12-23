# Change log

# Unreleased

Features:

- Markdown Git diffs look like a split code review: full-width red and green bands, source line numbers, highlighted words, and added and removed line counts. Both sides stay aligned and scroll together. The toolbar and the outline are hidden in a diff.

# 4.4.2 2026-12-16

Features:

- The PDF viewer is now pdf.js 6.5 (annotations are saved as before).
- The Java decompiler is now Vineflower 1.12.0: records, pattern `switch` and `yield` are decompiled to readable source. It needs Java 17 or later on the `PATH`.
- Command, view and setting titles are localized in every supported language, and the missing interface texts were added.

Fixes:

- The PowerPoint viewer opens again (the `chart.js` dependency was missing).
- The AI polish API key is kept in VS Code secret storage instead of the webview local storage, and no longer written to `~/.vscode-office-viewer.json`. Existing keys are migrated. Gemini streaming and the default models are fixed, and the dialog no longer waits forever when no AI is available.
- Markdown: upstream Vditor fixes, Mermaid 11.17.2, image titles stay in sync and clicks on iframes in the inline HTML editor work.
- Opening an image no longer registers the reload handler twice, and closing an archive viewer releases its state.
- Exporting Markdown in the web extension host reports that it is not available instead of silently failing.

Performance:

- 7z and rar archives are read in a worker thread, so a large archive no longer freezes the extension host.
- A CSV larger than 20 MB offers the text editor instead of loading it into the spreadsheet.
- Saving Word, Excel, Parquet and XMind files sends bytes instead of number arrays, PowerPoint thumbnails render when they scroll into view, and Markdown files are only re-read when their size or time changed.
- Icon maps are only sent to the archive and Git History views.

Package:

- About 900 KB smaller: `highlight.js` common languages, smaller AI provider icons and logo, `jszip` and KaTeX deduplicated, `iconv-lite` replaced by `TextDecoder`. The Vineflower decompiler adds 450 KB back.
- Replaced dependencies that were abandoned or had no public sources: `html-to-docx` 2.0.0, `devextreme-exceljs-fork` and `@cantoo/pdf-lib`.
- The disabled Sponsor banner is removed.

Maintenance:

- The project uses bun, and the CI runs the type check and an import cycle check.
- `UPSTREAM.md` records where each copied component comes from, and a weekly workflow reports new upstream versions.

# 4.4.1 2026-12-14

Fixes:

- Closing a modified xlsx, csv, parquet, svg, xmind or docx tab in the viewer now asks to save. The editors report their changes to VS Code, which shows the modified dot, saves them with Ctrl+S or the save button, and reverts them from the disk. VS Code cannot back them up for hot exit, so closing the window with unsaved changes shows its save prompt.
- Git History refreshes in a workspace opened through a symbolic link.
- Saving an Office file replaces it through a temporary file in the same folder and keeps its permissions.

Package:

- The knowledge graph folder `graphify-out` is no longer shipped inside the extension.

# 4.4.0 2026-12-14

Performance:

- The extension host bundle shrinks from 7.4 MB to 1.7 MB: the unused mermaid and axios packages are gone, and the export pipeline loads on first use.
- The icon theme and the Git repository discovery load on first use, and activation events already declared by the contributions are removed.
- Git History ignores build folders and git internals when watching the repository, no longer walks every commit of HEAD to grey out off-branch commits, and stops git commands that run past a timeout or an output cap.
- The Git History view, HEIC and TIFF conversion load on demand, so other viewers no longer download them.
- The class and image viewers no longer keep their webview alive while hidden.
- The spreadsheet keeps at most 50 undo steps and releases its window listeners when it reloads.
- The HTTP client caps a response at 200 MB, the AI client stops a stream that stays silent for 120 s, and request variables are released when their document closes.

Security:

- Text of a spreadsheet cell is no longer interpreted as HTML in the Excel editor.
- The React viewers run under a Content Security Policy.
- `chromiumPath` and `puppeteerArgs` can only be set by the user, not by a workspace, and `pasterImgPath` is ignored in untrusted workspaces.
- The Git History view only writes its own setting, checks hashes and ref names before passing them to git, and opens links through the same scheme filter as the other viewers.

Fixes:

- Markdown: typing in two bursts without auto save no longer raises a false "changed on disk" warning that dropped the second burst. Closing one of two editors on the same file no longer unregisters the other, and an external update no longer replaces text still waiting to be sent.
- Excel: the save button stays active when a write fails.
- Office files, zip archives: saved through a temporary file and a rename, and an empty result is refused.
- Parquet: saving keeps the original column types, and refuses files with list, struct or map columns instead of turning them into nulls.
- The font viewer works again with opentype.js 2.
- The image viewer and the Word editor build again after the dependency update.

Development:

- `vsce package` works again: `@types/vscode` matches `engines.vscode`.
- `bun run typecheck` and `eslint` report nothing, and the test suite covers git argument validation, the markdown disk baseline, atomic writes and Parquet saves.

# 4.3.7 2026-12-09

Markdown Editor:

- Ctrl+L opens Cursor's agents panel again: "Select block" has no default shortcut (map `selectBlock` in `shortcuts` to restore one), and the PDF viewer no longer uses Ctrl/Cmd+L for its dark mode.
- Changes made to the file by another tool, such as an agent saving it repeatedly, refresh the editor at most once per second, and only while its tab is visible.
- Ctrl + horizontal wheel no longer zooms the editor font.

Fixes:

- Find and replace in the Excel viewer replaces the text again.
- Copying a zip entry that has a comment no longer fails.

Development:

- `bun run typecheck` checks the extension, the webviews and Vditor; the three tsconfig files match the build.

# 4.3.6 2026-12-01

Markdown Editor:

- Switch to the built-in Markdown editor and back in the same tab. The last typed text is written into the document before the switch.

# 4.3.5 2026-12-01

Security:

- Previewing an HTML file no longer lets that file overwrite itself.
- The first launch no longer deletes the editor's WebStorage folder.
- The extension loads when a file is opened or a command is run, not at every window start.
- SheetJS, file-type, KaTeX, Mermaid, and the other libraries reported by `npm audit` are on fixed versions. The Word export stops when an ICNS entry has no length.
- The Markdown editor uses KaTeX 0.19.1, with the matching stylesheet and fonts.

# 4.3.4 2026-11-26

Markdown Editor:

- Highlight the changes when a document is viewed in a Git diff: red on the old side and green on the new one, per paragraph, list item, table row or code block. Both sides are blue when Git cannot tell which version comes first. In VS Code versions that open Markdown diffs as text, add `"workbench.diffEditorAssociations": { "*.md": "cweijan.markdownViewer" }`.
- Let table columns use the available width instead of wrapping at 300px.
- Add the `vscode-office.markdownMouseWheelZoom` setting to disable Ctrl/Cmd + wheel zoom.
- Leave Ctrl+Tab to VS Code: switching editors no longer inserts a tab in the document.
- Fix the pasted image path when a variable is used twice, or when a file or folder name contains `$`.

Excel viewer:

- Saving no longer erases the text of merged cells or drops cell notes, and files with notes written by openpyxl open again.

# 4.3.3 2026-11-25

Security fixes for the Markdown Editor. All users of 4.3.2 and earlier should update.

- A crafted Markdown file could run scripts or navigate the editor away as soon as it was opened.
- A click on a crafted Mermaid diagram could overwrite the file or open a web address.

What changes: frames (including embedded videos), forms and stylesheets inside a document are no longer active, and Mermaid `click` callbacks are disabled. Links in diagrams are kept.

# 4.3.2 2026-11-25

Markdown Editor:

- Show the document almost at once: a read-only preview appears while the editor loads, with the theme and layout of the last opening. It is skipped the very first time and for documents that reopen scrolled down.
- Raw HTML embedded in a document is left out of the preview and appears with the editor.

# 4.3.1 2026-11-25

Markdown Editor:

- Open documents faster: the Markdown engine is loaded together with the editor, and a document is no longer converted back to Markdown when it opens.
- Fix undo leaving the first letters of a word after a pause in typing.
- Less typing lag in large documents, with pending edits saved before they could be lost.
- Switching editors replaces the tab instead of adding a second one.
- Docx export keeps formatting (code line breaks, checkbox labels, callout titles, highlights, images), and export errors are shown.
- PDF / HTML / DOCX export runs directly from the context menu again. The export dialog added in 4.3.0 is removed.

Other viewers:

- Fix data loss when saving spreadsheets and CSV files (cell types and encodings are kept) and when extracting archives.
- Print works in the Docx viewer.

Security and privacy:

- Opened files can no longer run scripts or overwrite local data.
- Telemetry is removed.
- Vulnerable dependencies are updated.

# 4.3.0 (local build)

Markdown Editor performance:

- Fix code blocks refreshing one by one while scrolling: lazy CodeMirror mounting now observes the real scroll container with a 1500px pre-mount margin, renders with the grammar already loaded and batches mounts per frame.
- Remove a root-anchored `:has(.cm-focused)` CSS rule that restyled the whole document on every keystroke.
- Undo snapshots ignore CodeMirror mount state, avoiding 1s diff stalls; word-boundary history snapshots run when idle.
- No more full-document serialization on spaces; plain-text fast path for every document size.
- Apply minimal text edits to the VS Code document instead of replacing it entirely.
- Fix inline HTML void elements (e.g. `<img width>`) being dropped on save.

New:

- Text and background color for the selection.
- Drag to resize images (handles + reset), saved as `<img width>`.
- Export dialog for PDF / HTML / DOCX: editor theme or classic, font, size, line height, code font, page format, margins, output location.
- Configurable shortcuts via `vscode-office.markdownShortcuts`.
- Sponsor banner removed.

# 4.2.2 2026-10-15

Markdown Editor:

- Fix unexpected WikiLink editing and copy behavior.
- Fix text-to-speech not working by upgrading `msedge-tts`.
- Preserve original image paths when editing images in visual mode.
- Fix absolute file paths being incorrectly resolved relative to the workspace.

Excel and CSV:

- Improve smooth scrolling.

Images:

- Remember the mouse wheel mode selection.

# 4.2.1 2026-10-14

Markdown Editor:

- Add text-to-speech support (Pro).
- Support configuring keyboard shortcuts(Pro).
- Add a quick delete button for tables.
- Show a notification when navigation to an internal file fails.
- Disable single-tilde strikethrough.
- Restore the `preventMacOptionKey` config.
- Fix text numbers being lost when applying a heading.
- Fix unexpected scrolling to the top while editing.
- Fix handling of external code block updates in IR mode.
- Fix spaces being removed before inline elements in table cells when saving in WYSIWYG or IR mode.

Excel and CSV:

- Support rendering nested formulas.
- Support parsing CSV files with comments.
- Fix selection border misalignment after zooming.

PDF:

- Fix PDF link navigation.
- Automatically switch between light and dark themes when toggling high-contrast colors.

Archives:

- Use UTF-8 as the default ZIP view encoding.
- Display extraction notifications in the viewer UI.

Images:

- Improve image loading performance.

Git History:

- Deduplicate repository paths on Windows.

General:

- Support opening Markdown, CSV, and DOCX files in Live Share sessions.

# 4.2.0 2026-8-16

Markdown Editor:

- Support configuring automatic focus restoration.
- Reduce redundant focus restoration when switching tabs.
- Fix Shift+Enter not working in IR mode.
- Fix Markmap and heading anchor jumps in IR mode.

PDF:

- Update PDF.js to v3.1.
- Remove the extra green indicator on the bookmark sidebar.

XMind:

- Fix inability to drag the canvas.

Git History:

- Improve reset button hover color.
- Improve toolbar button placement.

# 4.1.9 2026-8-13

Markdown Editor:

- Support rendering workspace images.
- Support pasting images to workspace paths.
- Support Markmap diagrams with interactive features.
- Support WikiLink graph.
- Fix overlapping alert text in IR mode.
- Fix input issues after leaving the math formula editor.

Excel:

- Support opening empty XLSX files.

XMind:

- Support editing XMind files.

SVG:

- Support customizing the preview overlay.
- Use HTML syntax to support inline CSS highlighting.

Git History:

- Show details for stash and uncommitted changes.

Editor:

- Change dirty indicator to asterisk.

# 4.1.8 2026-7-28

Excel:

- Add insert image support.
- Add image crop tools.
- Add pivot table read/write support.
- Add select-all-cells support.
- Add advanced replace options.
- Improve XLSX loading performance.
- Improve image selection and dragging behavior.
- Fix inaccurate image drag anchor positioning.
- Hide the theme toggle while loading.

Markdown Editor:

- Fix link and image edit popover layout issues.
- Align frontmatter property key icons.

PDF:

- Improve sidebar styling.

# 4.1.7 2026-7-24

Markdown Editor:

- Support hard line breaks (`Shift+Enter`).
- Support opening PlantUML diagrams in the browser.
- Update Mermaid toolbar color scheme.
- Update Edit in VS Code icon color.

Excel:

- Add auto-fit columns action.
- Update toolbar VS Code icons.
- Polish sheet tab interaction area (WPS-style navigation, sheet list menu, and active tab scrolling).
- Fix:
  - Tolerate unsupported formats and formulas.
  - Fix inaccurate cell positioning after scrolling.
  - Fix workbook loading failure caused by expanded data validation rules.
  - Fix merged cell region recognition for the default selected cell.
  - Fix CSV loading failure when the first row is empty.

PDF:

- Add PDF Pro tools and polish the tools dialog.

Git History:

- Improve details dialog positioning.

# 4.1.6 2026-7-20

Markdown Editor:

- Focus the find input after clicking the find button.
- Fix anchor and footnote jump failure in documents.

Excel:

- Add formula bar.
- Improve VS Code theme compatibility.
- Add an Edit in VS Code action to the CSV editor toolbar.
- Add filter changes to history and increase zoom debounce delay.
- Fix:
  - Fix inability to save edited empty CSV files.
  - Sync clipboard highlight when switching sheets.
  - Prevent image selection when selecting a range.
  - Prevent images from appearing across all sheets.

Diff:

- Skip CSV and DOCX files in diff view.

# 4.1.5 2026-7-8

Fix:

- Fix unexpected file reload on edit.
- Prevent Zip Slip path traversal in archive extraction(Reported by Mykhailo Kholiev).

Git History:

- Improve git history view UI.
- Change date format to yyyy-MM-dd.
- Support more remote URL formats.

Markdown Editor:

New:

- Add Shift+Tab support.
- Add typewriter mode support.
- Add new line button for quick row insertion.
- Support quick drag to resize images(Pro Feature).

Update:

- Improve large file editing performance.
- Add replace feature to find component.
- IR mode: support block drag-and-drop and table enhancements.
- Beautify context menu and settings modal.
- Remove automatic double quote completion.
- Remove default 400px code block height limit.

Fix:

- Fix failure to edit tags and wikilinks normally.
- Fix extra blank line left after deleting sublist
- Fix settings modal closing when deleting prompt or model.

Excel:

Update:

- Copy cells with HTML formatting.
- Support zoom adjustment via scroll wheel.
- Preserve formatting when pasting from Excel.
- Support editable image drag and resize.
- Support cell selection in config function.
- Improve user interaction and context menu appearance.
- Change page scrolling from cell-based to pixel-based.

Fix:

- Fix find component focus accuracy.
- Fix vertical alignment display error.
- Fix cell text overflow, editor overlay, and row height.
- Fix cell interaction and descending sort after sorting.

# 4.1.3-4 2026-7-3

Fix:

- Fix SVG loading failure.
- Fix PPTX loading failure.

# 4.1.2 2026-7-3

Markdown Editor:

- Improve AI review panel.
- Add quick action presets for AI Polish.
- Add output language selection for AI Polish.

Fix:

- Fix math formulas and diagrams (Mermaid, PlantUML) not rendering correctly after code block lazy-loading optimization.

# 4.1.1 2026-7-3

Markdown Editor:

- Add code search support within code blocks.
- Improve editor performance when handling multiple code blocks.

Export:

- Move PDF export margin inside the content container.
- Upgrade html-to-docx for improved DOCX export quality.
- Dynamically load export dependencies (HTML, DOCX, PDF) to reduce extension size.

Git History:

- Add warning echo for Git operations.
- Fix graph being incorrectly dimmed.
- Align author filter options and simplify filtered graph.

Update:

- Improve view rendering performance.
- Replace cheerio with node-html-parser.
- Dynamically load Mermaid and Puppeteer to reduce extension size.

Fix:

- Resolve inline HTML rendering issue.
- Resolve file loading failure on Windows virtual space.

# 4.1.0 2026-7-1

New: Add Parquet file format support.

Markdown Editor:

- Improve visual design.
- Update keyboard shortcuts.
- Support code block font configuration.
- Improve light/dark mode switching logic.
- Fix failure to open relative path files in IR mode.
- Support font size adjustment via scroll wheel in the editor.

Pro:

- Introduce Pro license activation.
- Remove Sponsor banner after Pro activation.
- Support custom font color and background color editing.
- Support adjusting image width and height in the Markdown editor.
- Support beautiful PDF / HTML / DOCX export with theme, font, and font-size options.

Git History:

- Improve visual design.
- Adjust Git branch colors for better visibility in light mode.
- Gray out non-current commits while loading Git history view.
- Fix color inconsistency between graph lines and branches in Git history view.

# 4.0.9 2026-6-29

Update:

- Restore missing HTML viewer previewer registration.
- Fix outline loading failure caused by special headings (code blocks, line breaks).
- Improve file loading performance by streaming via webview URI instead of message buffer transfer.

# 4.0.8 2026-6-29

Markdown editor:

Update:

- Add image preview.
- Beautify CodeMirror toolbar.
- Disable latex syntax validation.
- Remember last selected theme preference.
- Sync settings to other editors after modification.
- Support expandable code blocks with configurable height.

Git History:

- Improve Git view and Git history view styling.
- Support double-click to quick push in Git view.
- Git history view supports pull and batch operations.

Fix:

- Support saving links with spaces.
- Fix class file decompilation failure.
- Fix Wikilinks in remote environment.
- Preserve bold text color in light theme.
- Prevent file cache generation after each view.
- Fix relative links and images in remote environment.
- Fix markdown editor loading issue for Russian locale.
- Fix the missing margin for the first child element at the top of the page.

# 4.0.7 2026-6-26

New:

- Support editing Vditor configuration via a configuration file.
- Markdown editor supports remote and web workspaces (vscode-vfs, vscode-remote).

Update:

- Beautify alert color.
- Improve PDF loading performance.
- Improve Git history view styling.
- Improve TIFF/HEIC loading performance.
- Change the default Excel font size to 11.
- Remove Git history caching for more accurate data.

Markdown:

- Add AI polish usage tip in settings panel.
- Fix CodeMirror font not syncing with typography settings.
- Fix pasted math formula blocks being converted into code blocks.

Fix:

- Fix incorrect read-only mode detection.
- Fix remote URL order in Git view with multiple repositories.

# 4.0.6 2026-6-26

New:

- Full support for Excel.
- Support editing DOCX files.
- Support the web version of VS Code.

Markdown:

- Support Wikilinks.
- Support AI-powered polishing.
- Support configuring editor typography.
- Support previewing and editing inline HTML.
- Support highlighting and autocompletion for latex formulas.

# 4.0.5 2026-6-23

Important: **Refactor Markdown editor**: beautified UI with modernized toolbar, in-page search (Ctrl/Cmd+F), and real-time code block editing

Other:

- Update Material Icons
- Add Kusto (KQL) syntax highlighting
- Beautify Git history view: refreshed styling and a commit details panel
- Support batch Git operations: push branches, add tags, and delete tags across multiple remotes in one action

# 4.0.4 2026-6-19

New:

- Add Kotlin syntax highlighting
- Add Nginx conf syntax highlighting
- Add anonymous usage telemetry (respects VS Code global telemetry settings)

Update:

- Beautify the SVG and PDF view
- Hide sponsor banner in Excel view while loading
- Refresh Git history after deleting filtered branches

# 4.0.3 2026-6-18

Important:

- Redesign the One Dark Modern theme
- Add Git history management feature

New:

- Add SVG editor
- Add support for ODS format
- Add syntax highlighting for TOML
- Add YAML outline and anchor navigation support

Update:

- Add dark mode toggle to PDF viewer
- Update markdown editor default theme
- Add icons for Parquet, SQLite, and DuckDB
- Change the default PPTX view to light mode
- Support quick switch color in markdown editor

# 4.0.2 2026-6-15

- Integrate HTTP client for `.http` and `.rest` files
- Support XMind, PSD, ICNS, HEIC and TIFF formats

# 4.0.1 2026-6-14

- Better zip viewer
- Fix excel save tip gone

# 4.0.0 2026-6-14

- Support pptx and epub files
- Support 7zip and tar.gz archives
- Better support for docx, excel, pdf and archives

# 3.5.7 2026-6-12

- Fixed paste image failed in markdown editor

# 3.5.6 2026-6-10

- Update puppeteer-core version
- Beautify zip,font,image and markdown view
- Fix command 'office.markdown.paste' hijacks ctrl/cmd+v

# 3.5.5 2026-6-8

- Update mermaid version
- Integrate Vditor resources
- Fix Excel cell shortcut keys not working on MacOS

# 3.5.4 2025-4-28

- Support edit excel and csv file.

# 3.5.3 2025-4-17

- Support view rar file.

# 3.5.2 2025-4-10

- Compatible with rest client.

# 3.5.1 2025-4-7

- Better support for zip viewer.
- Update extension name and icon.
- Support export markdown with Mermaid.

# 3.5.0 2025-1-14

- Remove markdown editor border.

# 3.4.8 2024-12-14

- Modify the font of the markdown editor.

# 3.4.6 2024-12-13

- Add more markdown editor theme.
- Support refresh for zip viewer.

# 3.4.2 2024-9-28

- Fixed "Edit In VS Code" shortcut not working.
- Fixed copying content failure in preview mode.

# 3.3.4 2024-6-4

- Better csv and zip support.

# 3.3.3 2024-5-6

- Support edit svg in VS Code.
- Fix shortcut key conflict with Copilot.
- Support display font item name and search font item.

# 3.3.2 2024-4-6

- Support sort zip items.

# 3.3.1 2024-3-30

- Update font and pdf viewer.

# 3.3.0 2024-3-29

- Rewrite the UI front end using React.

# 3.2.5 2024-3-8

- Add shortcut document.
- Update editor switch icon.
- Fix load chinese zip entry failed.

# 3.2.4 2024-3-5

New:

- Support view woff2 font.
- Support modifying editor theme individually.

Markdown

- Follow vscode editor font size.
- Add button to quick switch markdown editor.

Other:

- Support edit in vscode for csv.
- Support edit in vscode for svg.
- Only use image viewer for svg.

# 3.2.0 2024-3-4

- Use vscode default editor when diffing.
- Fix cannot save outline state for macOS.
- Fix cannot find chromium path on macOS.

# 3.1.7 2023-9-32

- Fix export markdown to docx fail.

# 3.1.5 2023-5-18

- Support view apk file.

# 3.1.4 2023-5-4

- Support view zip file.

# 3.1.2 2023-4-25

- Change inactive tab foreground color.

# 3.1.1 2023-4-24

- Update peek view colors.
- Remove semantic highlighting.

# 3.1.0 2023-4-13

- Better theme colors.
- Markdown:
  - Katex compatible wrong formula.
  - Load the chart with a white background.
  - Support for rendering latex formulas in an offline environment.

# 3.0.4 2023-4-11

- Modify the background color of the theme.

# 3.0.2 2023-4-5

- Update extension icon.

# 3.0.1 2023-4-3

- Fix git view cannot view pictures.
- Support for reloading workspace docx after file changes.
- PDF:
  - Fixed sometimes opening PDF failed.
  - Do not display the sidebar on small screens.
  - Support export markdown to pdf without outline.

# 3.0.0 2023-3-29

- Better docx rendering.

# 2.9.6 2023-3-7

- Reduce the size of the excel save notice.
- Support resizing the view through ctrl/meta with mouse scrolling.
- Word:

  - Fix cannot display images.
  - Fix pager jumping incorrectly.
  - Reduce pagination navigator size.
- Markdown:

  - Support hide toolbar.
  - Fix extension activation failure when rest client exists.
  - Support open hyperlinks via meta or middle mouse button.

# 2.9.5 2023-1-12

- Update the theme's editorInlayHint color.
- Markdown:
  - Show line numbers in code block previews.
  - Code block color styles can be configured.
  - Add the workspaceDir variable to pasted image paths.
  - Fix PDF export failing.
  - Fix images with absolute paths not showing.

# 2.9.4 2022-12-20

- Adjust code block colors.
- The chromium path used for PDF export can be configured.

# 2.9.3 2022-12-10

- Fix some PDF fonts failing to load.
- Improve the border color of QuickItem and menus.

# 2.9.2 2022-12-6

- Fix the table toolbar disappearing.
- Add a confirmation box when saving xlsx.
- Do not generate a table of contents when exporting HTML and docx.
- Fix image file names not showing when there are too many images.

# 2.9.1 2022-11-23

- Adjust the outline width of the markdown editor on small screens
- Adjust the page margins of PDFs converted from Markdown.

# 2.9.0 2022-11-9

- Speed up extension activation.

# 2.8.1 2022-10-29

- Fix preview html unable to load images.
- Markdown:
  - Support export to docx.
  - Fix hr can not display on dark theme.
  - Edit math formulas using different background colors.
  - Fix export pdf not rendering math formulas that start or end with spaces.

# 2.8.0 2022-10-24

- Change markdown editor default language to english.
- Supporting change of language for editor [en_US, ja_JP, ko_KR, ru_RU, zh_CN, zh_TW]

# 2.7.9 2022-10-23

- Fix the toolbar missing on small screens.

# 2.7.8 2022-10-19

- Markdown:
  - Fix math formulas rendering incorrectly in exported PDFs.
  - Improve markdown rendering with the built-in theme.
- Pdf:
  - Show the outline view first.
  - Polish some visuals.
  - Fix the outline showing only two levels.

# 2.7.7 2022-10-18

- markdown:
  - Upgrade katex.
  - Pin the toolbar position.
  - Remember the last editing position of a file.
  - Fix the total count not updating when switching between markdown files.
  - Fix broken toolbar styles on small screens, and the outline not showing.

# 2.7.5 2022-10-12

- Improve focus when switching the outline.

# 2.7.4 2022-10-11

- markdown
  - Fix the word count not updating live.
  - Fix images not showing in the diff view.
  - Fix no live update after external edits in some cases.
- Fix excel updates not being saved.
- The image viewer supports zooming with ctrl+scroll.

# 2.7.3 2022-10-5

- Improve the focus logic.
- Support ctrl+shift+v to paste as plain text.
- Add automatic cleanup of the webview cache.
- Markdown:

  - Detect the type of pasted images automatically.
  - Fix the selected text remaining after pasting text.
- HTML preview supports loading local js files.

# 2.7.2 2022-9-15

- Remove spaces from image names.
- Fix latex formulas being cut off.

# 2.7.1 2022-9-5

- Improve editor focus restoration.

# 2.7.0 2022-9-2

- Upgrade vditor.
- Add a delay when setting the editor focus.
- Polish the context menu style, hide the menu when clicking elsewhere.

# 2.6.9 2022-8-29

- Fix the code block background color.

# 2.6.8 2022-8-28

- Markdown: fix the setting for showing images with absolute paths having no effect.
- Xlsx:
  - Support viewing xlsm files.
  - Open excel files faster.
  - Fix xlsx columns beyond 26 not showing.

# 2.6.7 2022-8-28

- Markdown:
  - Fix horizontal rules not showing.
  - Remove auto-completion of single quotes and dollar signs.
  - Use circled numbers for the table of contents in exported PDFs.
  - Code preview can be disabled, change the code block background color.
- Fix broken pages when viewing docx files with many pages.

# 2.6.1 2022-6-19

- Fix relative-path markdown files not opening in Vditor.

# 2.6.0 2022-6-13

- Improve theme adaptation.
- Fix unrelated logs printed while editing markdown.

# 2.5.8 2022-6-7

- Support opening dotx files
- The markdown editor supports opening image hyperlinks
- Update the hyperlink color

# 2.5.7 2022-6-7

- Improve the image paste logic
- Improve the border color of the automatic theme
- Update the word count after saving
- Change the default code theme

# 2.5.5 2022-5-28

- The markdown pasted image path can be configured
- Update vditor

# 2.5.1 2021-12-29

- Improve stability, fix images sometimes failing to save
- Support save outline open state.

# 2.5.0 2021-12-27

- Update markdown editor:
  - To open a hyperlink, need to hold down ctrl.
  - Support chose image from toolbar.
  - Update editor when external update.
  - Open source code editor as beside.
- Fix puml editor not trigger save.
- Fix html preview not support untitle document.

# 2.4.2 2021-12-4

- Fix markdown editor cannot cut, loss focus.

# 2.4.1 2021-9-9

- Rollback docx support.
- Fix http auto-complection fail.
- Reduce markdown editor cache usage.

# 2.4.0 2021-8-3

- Better http client support.
- Fix markdown editor cannot save.

# 2.2.2 2021-6-19

- Speed up picture pasting

# 2.2.0 2021-6-2

- Not trigger vscode hotkey when match markdown hotkey.
- Support immediately preservation.

# 2.1.1 2021-5-27

- Change vditor mode from ir to wysiwyg.
- Fix markdown cannot type tab.
- Reduce markdown editor padding.

# 2.0.0+

- Support ods file.
- Remove top button of word document.
- Remove markdown style.
- Support inline markdown.
- Support export to html.
- Markdown support auto quote.
- Change viewer name as editor.
- Change default markdown editor as vditor.

# 1.9.1 2021-1-18

- Fix cannot view big xmind.
- Support follow theme with docx viewer.
- Image viewer support show pixel.

# 1.9.0 2020-12-30

- Support view csv file with utf8 encoding.

## 1.8.9 2020-12-21

- Update java decompiler version, change priority as option.
- Markdown editor support paster as plain text.

## 1.8.1 2020-11-24

- Change export markdown pdf chinese font to 'Song  style'
- Export markdown auto add bookmarks.
- Update markdown list style.

## 1.8.0 2020-11-24

- Support play flash swf animation.

## 1.7.10 2020-11-23

- Support open link from markdown.

## 1.7.9 2020-11-19

- support paste image file in markdown editor.

## 1.7.7 2020-11-17

- Update status bar when open markdown editor.

## 1.7.5 2020-11-11

- Add java class decompiler.

## 1.7.1 2020-11-3

- Support generate outline for pdf.

## 1.7.0 2020-11-2

- Support export markdwon to pdf.
- Support edit xlsx, xls, csv.

## 1.6.0 2020-10-19

- Add font viewer.
- Adjust markdown style and fix save fail bug.

## 1.5.0 2020-10-16

- Enhance Image viewer.

## 1.4.3 2020-10-12

- Fix paste fail in terminal.
- Using hyperMD as default markdown editor.

## 1.4.0 2020-10-9

- Integrate stackedit to edit markdown.
- Add csv support.

## 1.3.0 2020-10-8

- Add plantuml support.
- Adjust svg css.

## 1.2.0 2020-10-8

- Add pdf support.
- Add xmind support.

## 1.1.0 2020-10-8

- Add epub support.
- Add svg support.
- Add photoshow support.
- Add windows reg support.
- Add paginition to docx view..
