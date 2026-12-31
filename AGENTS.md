# AGENTS.md

Orientation for agents. [`README.md`](README.md) has the build commands.

## What this is

The desktop edition of OpenDocument Reader, for Windows, macOS and Linux. It is
a Tauri 2 app. The Rust side owns the windows, the menus and the file access.
The frontend owns the user interface, and it runs the core.

The renderer is [OpenDocument.core](https://github.com/opendocument-app/OpenDocument.core).
Unsupported formats and rendering bugs belong there, not here.

## Architecture

```
src/core/backend.ts        the Backend interface: the only way to the core
src/core/wasm-*.ts         the Backend over the WebAssembly core, in a Web Worker
src/viewer/shell.ts        one window: its documents, side by side, what comes and goes, the menu
src/viewer/tab-bar.ts      the tabs in the bar, and a tab that is dragged out
src/viewer/document-list.ts the list of the open documents, where the tabs have no room
src/viewer/elements.ts     elements that the code makes, where no markup has them
src/viewer/markup/         the markup of the start screen, of a document, of the edit strip
src/viewer/viewer.ts       the pane of a document: its controls and messages, and what they do
src/viewer/start-screen.ts the pane without a document: new ones, recent files, checkpoints
src/viewer/opening-panel.ts what goes on while a document opens, and the question for its password
src/viewer/open-document.ts opens a file in the engine: its type, its password, what may be done with it
src/viewer/session.ts      one open document: the engine's, its file, its changes
src/viewer/title-bar.ts    the bar as the title bar: dragging, the window's buttons, the menu button
src/viewer/document-frame.ts the frame of the rendered document, and the talk with it
src/viewer/page.ts         what the parts of the viewer may ask of the rendered document
src/viewer/parts.ts        what the overview lists, its pictures, the changes to the parts
src/viewer/overview.ts     the overview itself: the list and its menu
src/viewer/reorder.ts      a drag that moves an item of a list
src/viewer/sheet-tabs.ts   the tabs of a workbook and their menu
src/viewer/edit-offers.ts  what a page takes of edits, and the hint for it
src/viewer/edit-strip.ts   the edit strip, made of the tools below
src/viewer/strip-layout.ts closes groups of the strip into buttons where it is narrow
src/viewer/format-tools.ts font, size, alignment, lists and indents
src/viewer/colour-tools.ts the colours and the palette
src/viewer/structure-tools.ts rows and columns, and slides
src/viewer/insert-tools.ts pictures, tables, comments, the pen of a document
src/viewer/mark-tools.ts   the marks of a pdf
src/viewer/signature.ts    the signature pad
src/viewer/comment-form.ts the strip a comment is typed into
src/viewer/search.ts       the search strip
src/viewer/cell-notes.ts   the notes about cells: not shown, or not computed
src/viewer/archive-entries.ts reads an entry of an open archive, or saves it
src/viewer/views.ts        the views of a document: the whole, and its sheets, slides or pages
src/viewer/print-markup.ts renders a document for the print window
src/viewer/zoom.ts         the zoom of the page
src/viewer/slide-show.ts   the slide show, over the whole window
src/viewer/text-scale.ts   the size of the text for reading
src/viewer/picture.ts      a picked picture, made ready for the engine
src/viewer/controls.ts     finds the controls of a pane, places popups, hears a press outside
src/viewer/alert.ts        the message under the bar of a document
src/viewer/saving.ts       writes a document to its file, unless another program changed that
src/viewer/kept-changes.ts the checkpoints of a document: kept, restored, dropped
src/viewer/leaving.ts      how a document goes: the question at a close, the move to another window
src/viewer/changes.ts      the unsaved changes of one document, and the bytes for a save
src/viewer/checkpoint.ts   makes the file of a checkpoint
src/viewer/autosave.ts     when a checkpoint of unsaved changes is made
src/viewer/frame-bridge.js runs inside the rendered document, talks over postMessage
src/platform.ts            files, dialogs, menus: everything from Tauri
src/errors.ts              what was thrown, in words
src/file-names.ts          the parts of a path
src/smoke.ts               goes through the window as a user does, to check a build
src/preferences.ts         what is kept in the local storage
src/recents.ts             the files opened last
src-tauri/src/lib.rs       starts the app and joins the modules below
src-tauri/src/document_windows.rs the document windows: which has which file, what comes to each
src-tauri/src/print.rs     the windows that print
src-tauri/src/smoke.rs     what the smoke mode is told, and its report
src-tauri/permissions/     which commands each kind of window may call
src-tauri/src/files.rs     reads and writes of the files of the user
src-tauri/src/title_bar.rs what the system says about title bars, and the shortcuts
src-tauri/src/title_bar/   for Windows: the keys of the web view, and the snap layouts
src-tauri/src/checkpoints.rs the checkpoints in the data directory of the app
src-tauri/src/menu.rs      the menu bar; a click is a `menu` event to the focused window
```

- **The engine is behind `Backend`.** The viewer calls nothing else of the
  core. A native backend, for example the core's HTTP server as a sidecar, can
  replace the WebAssembly one without a change to the viewer.
- **The viewer comes from the website.** `viewer.ts`, `shell.ts` and
  `frame-bridge.js` are ports of `src/scripts/` in OpenDocument.web. A fix in one is usually a fix in
  the other. The rendered document runs in a `sandbox="allow-scripts"` frame
  with an opaque origin, so it cannot reach Tauri.
- **A part of the viewer owns its controls and its state.** `viewer.ts` makes
  each with `create*`, gives it a `Page` or a small host, and calls only what it
  returns. No part knows another, and only the two panes, `viewer.ts` and
  `start-screen.ts`, use Tauri: what a part needs of it comes with its host. The
  edit strip does the same for its tools.
- **One viewer per document, several in a window.** Each has a pane of the grid
  with its own bar, frame and state, and the start screen is a pane too. A pane
  never moves in the page, because a frame that moves loads again. Each
  has an engine of its own, so a file that breaks one takes no other along, and
  a second one for checkpoints.
- **A file joins the front window as a tab.** A file that is open somewhere
  shows there, and loads again if it changed on the disk. With unsaved changes
  it stays, and a save asks for another place. A tab that is dragged out goes to
  a new window as its file, or as a checkpoint where it has unsaved changes. On
  macOS the system sends files with `RunEvent::Opened`, on Windows and Linux a
  second launch hands its arguments to the first through the single-instance
  plugin.
- **The bar of the page is the title bar of a document window.** Its empty room
  drags the window, so a new control in it is a `button`, and some room stays
  free at 480 px. On macOS the system's buttons lie over it. On Windows and Linux
  the page has its own, the menu bar opens from a button, and `title_bar.rs`
  catches the shortcuts. Print windows keep the title bar of the system.
- **Every document window is the one in `tauri.conf.json`.** Rust makes them all
  from it, also `main`, so a setting there is for each.
- **An event for one window needs a listener with a target.** `hear` in
  `platform.ts` has it. Without one, the other windows hear it too.
- **A save writes a temporary file beside the target and renames it over the
  target**, so a failed save never leaves half a document. A symbolic link
  stays, and its file is written. A file that changed on the disk since it was
  opened is not overwritten: the save asks for another place.
- **A checkpoint never touches the user's file.** Unsaved changes go into a
  second decode in an engine of its own, and the result into the data directory
  of the app. A document with a password is kept only encrypted, and its raw
  changes are never written. A save, a discard and a close remove it, but
  nothing removes one that another document has open.
- **The page keeps the ids of its first render.** Its logs apply to the file as
  it was opened, never to what a save wrote.
- **Print renders the view again** with every part laid out, and a `print-*`
  window shows it as a top-level page. On macOS, Tauri prints only a top-level
  page, not a frame. The print windows get no file access.
- **A new command needs an entry in `src-tauri/permissions/windows.toml`.**
  Tauri refuses a command there is none for, so no command checks its caller.
- **The CSP keeps `'unsafe-inline'`**, because the srcdoc frame takes the
  policy of its parent and the renderer writes inline scripts and styles.
  `dangerousDisableAssetCspModification` stops Tauri from adding hashes, which
  would switch `'unsafe-inline'` off.
- **No Undo item in the menu.** The page owns its edit log and takes the undo
  chord itself.
- **No edition gate, no ads, no store.** How the desktop app earns money is
  not decided yet.

## Checks

- `npm run check` type-checks the frontend.
- `npm test` runs the unit tests in `test/unit/`, and `test/browser/`: the
  frontend in the Chrome of the computer, with `fake-tauri.js` for the Rust
  side.
- `cargo fmt --check` and `cargo clippy --all-targets -- -D warnings` in
  `src-tauri/` find nothing.
- `cargo test` in `src-tauri/` tests the file access and who holds a checkpoint.
  It needs `dist/`, so run `npm run build` first.
- `node test/smoke.mjs <app binary>` opens every file in `test/documents/` in
  the built app, goes through the window by its controls, and saves a copy. CI
  runs it on all three systems. A file named `encrypted-<password>.<ext>` opens
  with that password.

## Rules

- The app compiles no C++. It uses the WebAssembly build of the core from npm,
  `@opendocument/odr-core`. Change the version in `package.json` only.
- `public/odr/` is generated by `scripts/sync-odr.mjs`. Do not commit it.
- The document stays on the computer. The app makes no network request.
- Keep the identifier `app.opendocument.desktop`. A new identifier is a new app
  for the stores and for the settings on disk.
