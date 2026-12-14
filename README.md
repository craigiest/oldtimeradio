# Old Time Radio player

A web app for playing old time radio programs from the Internet Archive on an iPhone, designed for an elderly listener. See [`SPEC.md`](SPEC.md).

Status: Phase 0 (iPhone risk tests) done, see [`phase0/README.md`](phase0/README.md). Phase 1 (catalog) done for the 7 default shows. The player itself is Phase 2.

## Rebuild the catalog

The app never searches archive.org. It reads the static files in `catalog/`, which `tools/build-catalog` writes from `https://archive.org/metadata/<identifier>`.

Requirements: Python 3.8 or newer (standard library only) and an internet connection.

```bash
tools/build-catalog
```

It writes:

| File | What it holds |
|---|---|
| `catalog/shows.json` | Each show's id, name, genre, `groupBy` (`year`, or `number` for shows sorted by episode number; used by the year dial), archive.org identifiers and episode count, plus the default favorites. |
| `catalog/<show-id>.json` | That show's episodes in broadcast order: identifier, file, title, air date, episode number, duration (seconds), size (bytes). |
| `catalog/review.csv` | Everything a person should check: titles that could not be parsed cleanly, duplicates dropped, files excluded. |

It writes nothing if any identifier fails or has no MP3 files.

### Inputs you edit

- `catalog/sources.json`: the shows, their genre, the names to strip from filenames, the sort order (`date`, or `number` when air dates are missing), patterns for files that are not episodes, and the archive.org identifiers. Add an identifier only after checking the item on archive.org.
- `catalog/overrides.json`: corrections, keyed by `"<identifier>/<filename>"`. Fields: `title`, `date` (`YYYY-MM-DD`, `YYYY-MM` or `YYYY`), `number`, `exclude: true`, `reviewed: true` (accept as built), `note` (why; ignored by the script). They survive rebuilds, and any entry marks that file as reviewed so it leaves `review.csv`.

Workflow: run the script, read `review.csv`, add overrides, run again, commit `catalog/`.

`--cache DIR` keeps the downloaded metadata in `DIR` and reuses it, which is quicker while adding overrides.

### Tests

```bash
python3 -m unittest discover tools
```
