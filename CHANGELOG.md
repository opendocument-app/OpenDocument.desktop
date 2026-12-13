# Changelog

User-facing changes of the desktop app, including what the app takes from the
OpenDocument core.

Add an entry under `Unreleased` in the pull request that makes the change.
Before a release, a pull request changes that heading to the version.

## Unreleased

- A new start screen, as in the web app: make a text document, spreadsheet,
  presentation or drawing, open a file, or pick a recent one.
- Files inside an archive open and save.
- A file in an archive that does not open leaves you on the archive, which says why.
- A password-protected file in an archive asks for its password.
- Text documents show their page headers and footers, and number headings and
  lists as LibreOffice does.
- Shapes and slides show their gradients, patterns, background pictures, shadows
  and Fontwork text.
- Slides no longer show "Click to edit" placeholders from their master.
- The edit tools come in the apps' order, and close into groups in a narrow
  window instead of wrapping. One color palette with recent colors and the
  page's own. Undo and Redo sit next to Save.
- Presentations get new slide, text box, move and delete slide.
- Redo brings back a PDF mark that Undo took.
- Core 7.12.2: more PDF and JPEG files are recognized, Cyrillic text in some PDFs
  no longer goes missing, and an ODS sheet shows its empty grid.
- Core 7.14.0: RAR, tar and gzip archives open as a list of their files, a screen
  reader reads a picture's description, old OpenOffice.org documents show all
  their content, and more damaged PDFs open.

## 0.1.0

- The first version of OpenDocument Reader for Windows, macOS and Linux. It opens
  OpenDocument, Word, Excel, PowerPoint, PDF, Pages, Numbers, Keynote and more,
  also with a password.
- Edit and save text documents, spreadsheets and presentations, and mark up PDFs.
- Search, zoom, print, a tab for each sheet, recent documents, and new empty
  documents.
