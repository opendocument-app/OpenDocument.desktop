# Changelog

User-facing changes of the desktop app, including what the app takes from the
OpenDocument core.

Add an entry to [`changelog.d`](changelog.d/README.md) in the pull request that
makes the change. Before a release, a pull request runs
`node scripts/changelog.mjs cut <version>`, which writes the entries here.

## 0.2.0

- A new start screen, as in the web app: make a text document, spreadsheet,
  presentation or drawing, open a file, or pick a recent one.
- See all pages of a PDF, all slides or all sheets at a glance, and go to one
  with a click. Move, turn, add and delete pages and slides there, also by
  dragging.
- Unsaved changes are kept on this computer while you edit, so a crash no longer
  loses them.
- Password-protected Office and OpenDocument files can be edited. A save keeps
  the password.
- Sign a PDF: draw your signature once and place it with a tap.
- Turn, move, add and delete the pages of a PDF.
- Lists, indents, fonts, superscript and subscript, pictures, tables and comments
  in text documents.
- New slide, text box, move and delete slide in presentations, and slide shows.
- Add, move and delete the sheets of a workbook at its tabs.
- Draw and erase in text documents, presentations and spreadsheets, and erase in
  PDFs.
- The edit tools are the same as in the apps, and close into groups in a narrow
  window. One color palette with recent colors and the page's own.
- A text size for reading in text documents, kept for the next one: the AA
  button, or Larger Text and Smaller Text in the View menu.
- Files inside an archive open and save, also with a password. RAR, tar and gzip
  archives open as a list of their files.
- Pasted text keeps its formatting in text documents and on slides.
- A slide's text box can be moved and resized by touch.
- Text documents show their page headers and footers, comments and the fonts they
  carry, and number headings and lists as LibreOffice does.
- Shapes and slides show their gradients, patterns, background pictures, shadows
  and Fontwork text, and no "Click to edit" placeholders.
- Scanned PDFs open much faster, and more PDFs open, also damaged ones.
- Old OpenOffice.org documents show all their content.
- A screen reader reads a picture's description.
- A photo from a phone is upright in other office apps too, and one over 10 MB is
  made smaller instead of refused.
- What you type while a file is being saved, or with an input method such as
  Chinese or Japanese, is no longer lost.
- An edit that cannot be saved no longer keeps the other edits from being saved.
- Undo and redo work for every change to a PDF.
- Smaller fixes to the edit tools, spreadsheets, lists and pictures.

## 0.1.0

- The first version of OpenDocument Reader for Windows, macOS and Linux. It opens
  OpenDocument, Word, Excel, PowerPoint, PDF, Pages, Numbers, Keynote and more,
  also with a password.
- Edit and save text documents, spreadsheets and presentations, and mark up PDFs.
- Search, zoom, print, a tab for each sheet, recent documents, and new empty
  documents.
