# Changelog

User-facing changes of the desktop app, including what the app takes from the
OpenDocument core.

Add an entry to [`changelog.d`](changelog.d/README.md) in the pull request that
makes the change. Before a release, a pull request runs
`node scripts/changelog.mjs cut <version>`, which writes the entries here.

## 0.1.0

- The first version of OpenDocument Reader for Windows, macOS and Linux. It opens
  OpenDocument, Word, Excel, PowerPoint, PDF, Pages, Numbers, Keynote and more,
  also with a password.
- Edit and save text documents, spreadsheets and presentations, and mark up PDFs.
- Search, zoom, print, a tab for each sheet, recent documents, and new empty
  documents.
