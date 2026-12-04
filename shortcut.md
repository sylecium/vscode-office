## English

### Summary

| Name                   | Keymap                 | Remarks           |
| ---------------------- | ---------------------- | ----------------- |
| Emoji                  | :/⌘ E                 |                   |
| Headings               | Ctrl H / ⌘ H          | see below         |
| Bold                   | Ctrl B / ⌘ B          |                   |
| Italic                 | Ctrl I / ⌘ I          |                   |
| Strikeout              | Ctrl S / ⌘ S          |                   |
| Link                   | Ctrl K / ⌘ K          | see below         |
| Unordered List         | Ctrl L / ⌘ L          | see below         |
| Ordered List           | Ctrl O / ⌘ O          | see below         |
| Task List              | Ctrl J / ⌘ J          | see below         |
| Blockquote             | Ctrl ; / ⌘ ;          | see below         |
| Horizontal             | Ctrl Shift H / ⌘ ⇧ H |                   |
| Code Block             | Ctrl U / ⌘ U          | see below         |
| Inline Code            | Ctrl G / ⌘ G          |                   |
| Insert Block to Before | Ctrl Shift B / ⌘ ⇧ B | wysiwyg & ir mode |
| Insert Block to End    | Ctrl Shift E / ⌘ ⇧ E | wysiwyg & ir mode |
| Table                  | -                     | see below         |
| Undo                   | Ctrl Z / ⌘ Z          |                   |
| Redo                   | Ctrl Y / ⌘ Y          |                   |
| Hide Edit              | Ctrl P / ⌘ P          | sv mode           |
| Fullscreen             | Ctrl ' / ⌘ '          |                   |
| Move Block to Up       | Ctrl Shift U / ⌘ ⇧ U | wysiwyg & ir mode |
| Move Block to Down     | Ctrl Shift D / ⌘ ⇧ D | wysiwyg & ir mode |
| Remove                 | Ctrl Shift X / ⌘ ⇧ X | wysiwyg mode      |
| At User                | @                      |                   |
| Mistyped               | Backspace              |                   |

### Headings Ctrl H / ⌘ H

| Name    | Keymap                                   |
| ------- | ---------------------------------------- |
| Bigger  | Ctrl + / ⌘ +                            |
| Smaller | Ctrl - / ⌘ -                            |
| H1-H6   | Ctrl Alt 1/2/3/4/5/6 / ⌘ ⌥ 1/2/3/4/5/6 |
| Menu    | Ctrl H / ⌘ H                            |

### Link Ctrl K / ⌘ K

| Name                  | Keymap               |
| --------------------- | -------------------- |
| Toggle Input and Link | Alt Enter / ⌥ Enter |
| Toggle Input          | Tab                  |

### List Ctrl L/O/J / ⌘ L/O/J

| Name         | Keymap                                                          | Remarks                                                        |
| ------------ | --------------------------------------------------------------- | -------------------------------------------------------------- |
| Indent       | Tab``Ctrl Shift I / ⌘ ⇧ I                              | Tab: Caret must be at Zero                                     |
| Unindent     | Shift Tab / ⇧ Tab``Ctrl Shift O / ⌘ ⇧ O``Enter | Shift Tab / ⇧ Tab: Caret must be at Zero``Enter: Empty |
| Toggle Check | Ctrl Shift J / ⌘ ⇧ J                                          | Task List                                                      |

### Blockquote Ctrl ; / ⌘ ;

| Name                    | Keymap                           | Remarks                                                         |
| ----------------------- | -------------------------------- | --------------------------------------------------------------- |
| Move Caret to Top Start | Ctrl Alt Enter / ⌘ ⌥ Enter     | wysiwyg mode                                                    |
| Move Caret to Top End   | Alt Enter / ⌥ Enter             | wysiwyg mode                                                    |
| Insert Blockquote       | Ctrl Shift : / ⌘ ⇧ :``> | Ctrl Shift : / ⌘ ⇧ :: Block Element``>: Inline Element |
| Toggle Blockquote       | Ctrl ; / ⌘ ;                    |                                                                 |

### Code Block Ctrl U / ⌘ U

| Name                        | Keymap               |
| --------------------------- | -------------------- |
| Toggle Input and Code Block | Alt Enter / ⌥ Enter |
| Hide Edit                   | Escape               |
| Select all Code Block       | Ctrl A / ⌘ A        |

### Table

| Name                        | Keymap                               |
| --------------------------- | ------------------------------------ |
| Insert 1 above              | Ctrl + / ⌘ ⇧ F                     |
| Insert 1 below              | Ctrl + / ⌘ +                        |
| Delete Row                  | Ctrl - / ⌘ -                        |
| Insert 1 left               | Ctrl Shift + / ⌘ ⇧ G               |
| Insert 1 right              | Ctrl Shift + / ⌘ ⇧ +               |
| Delete Column               | Ctrl Shift - / ⌘ ⇧ -               |
| Left Alignment              | Ctrl Shift L / ⌘ ⇧ L               |
| Center Alignment            | Ctrl Shift C / ⌘ ⇧ C               |
| Right Alignment             | Ctrl Shift R / ⌘ ⇧ R               |
| Move Caret to Input         | Alt Enter / ⌥ Enter                 |
| Toggle Input                | Tab                                  |
| Move Caret to Previous Cell | Shift Tab / ⇧ Tab``Backspace |
| Move Caret to Next Cell     | Tab                                  |

## Custom shortcuts

Remap any Markdown editor command with the `vscode-office.markdownShortcuts` setting (applied live):

```jsonc
"vscode-office.markdownShortcuts": {
  "bold": "ctrl+shift+b",        // Ctrl+B no longer bolds
  "text-color": "ctrl+alt+c",
  "heading2": "ctrl+shift+2",
  "moveBlockDown": "ctrl+alt+j",
  "deleteBlock": ""              // disable Ctrl+Shift+K
}
```

- Modifiers: `ctrl`, `alt`, `shift`, `meta`, `mod` (Cmd on macOS, Ctrl elsewhere).
- Keys: letters, digits, `up` / `down` / `left` / `right`, `enter`, `tab`, `space`, `escape`, `f1`-`f12`, symbols.
- Commands: toolbar items (`bold`, `italic`, `strike`, `text-color`, `link`, `list`, `ordered-list`, `check`, `quote`, `code`, `inline-code`, `table`, `line`, `outline`, `find`, `undo`, `redo`), `heading1`-`heading6`, `paragraph`, and block commands (`moveBlockUp`, `moveBlockDown`, `copyBlockUp`, `copyBlockDown`, `deleteBlock`, `selectBlock`, `insertBlockBelow`, `insertBlockAbove`).
- A combo also bound to a VS Code command (e.g. `ctrl+shift+b` = Run Build Task) may be handled by VS Code as well: prefer free combos.
