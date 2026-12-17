# changelog.d

One file per pull request, named after its branch: `core-7.12-toolbar.md`. It
holds the entries as they will read in `CHANGELOG.md`:

```md
- Files inside an archive open and save.
```

A file of its own per pull request means two pull requests never edit the same
lines. `node scripts/changelog.mjs` prints what the next section says. Before a
release, `node scripts/changelog.mjs cut <version>` writes the entries into
`CHANGELOG.md` and deletes the files. Edit the wording there, in the same pull
request.
