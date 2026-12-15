# Old Time Radio player

A web app for playing old time radio programs from the Internet Archive on an iPhone, designed for an elderly listener. See [`SPEC.md`](SPEC.md).

Status: Phase 0 (iPhone risk tests) and Phase 1 (catalog) done. Phase 2 (one radio face: tuning scale, show/year/episode dials, keys; saved progress) and Phase 3 (Settings on the back, reached by turning the radio around with a sideways drag on the speaker grille: favorites and their order, resetting a show, export and import for moving to a new phone) built. Phase 5 (the vetted shows: 50 in all) built. Phase 4 (opening without the internet, saving programs for offline listening, updates from Settings) built.

## Files

| Path | What |
|---|---|
| `index.html`, `css/app.css`, `js/` | The app. No build step: plain HTML, CSS and JavaScript modules. |
| `data/` | Static show and episode lists (see below). Not named "catalog": some iPhone content blockers refuse web addresses containing that word. |
| `sw.js` | Service worker: keeps the page, code and program lists on the phone so the radio opens without the internet. |
| `tools/` | The catalog script and its tests. |
| `phase0/` | The Phase 0 test page. Not part of the app. |

## Releasing a change

Run `tools/bump-version` before committing any change to `index.html`, `css/`, `js/` or `data/`. Every file the page loads is asked for with that version number (`?v=8`), so a phone never mixes an old cached file with a new page. It also sets `sw.js` to the same version and lists the program files it keeps.

Phones keep the release they have until the radio is next opened (a new release downloads in the background), or until Settings → Updates → Check for update → Update now.

## Troubleshooting on a phone

Add `?debug` to the address (`…/oldtimeradio/?debug`) to see startup errors and dial measurements in a box on screen.

## Put it online (GitHub Pages)

1. On github.com open the repository, then **Settings > Pages**.
2. **Source:** "Deploy from a branch". Pick the branch and `/ (root)`. Save.
3. After a minute or two the app is at `https://<user>.github.io/<repo>/`.

## Move to another server

Copy the whole folder to any static web server that serves HTTPS. Every link in the app is relative, so it works in any folder. Nothing on the server runs code.

## Install on the iPhone

Install first, then set up inside the installed app: data set up in Safari does not carry over.

1. Open the app's address in Safari.
2. Tap Share, then **Add to Home Screen**, then **Add**.
3. Open **Radio** from the Home Screen.

## Rebuild the catalog

The app never searches archive.org. It reads the static files in `data/`, which `tools/build-catalog` writes from `https://archive.org/metadata/<identifier>`.

Requirements: Python 3.8 or newer (standard library only) and an internet connection.

```bash
tools/build-catalog
```

It writes:

| File | What it holds |
|---|---|
| `data/shows.json` | Each show's id, name, genre, `groupBy` (`year`, or `number` for shows sorted by episode number; used by the year dial), archive.org identifiers and episode count, plus the default favorites. |
| `data/<show-id>.json` | That show's episodes in broadcast order: identifier, file, title, air date, episode number, duration (seconds), size (bytes). |
| `data/review.csv` | Everything a person should check: titles that could not be parsed cleanly, duplicates dropped, files excluded. |

It writes nothing if any identifier fails or has no MP3 files.

### Inputs you edit

- `data/sources.json`: the shows, their genre, the names to strip from filenames, the sort order (`date`, or `number` when air dates are missing), patterns for files that are not episodes, the archive.org identifiers, `titles: "tag"` for items whose ID3 title tags are cleaner than their filenames, and `addOnly`: identifiers that only fill gaps (a file from one is kept only if it has a full date and no other item has a broadcast that day). Add an identifier only after checking the item on archive.org.
- `data/overrides.json`: corrections, keyed by `"<identifier>/<filename>"`. Fields: `title`, `date` (`YYYY-MM-DD`, `YYYY-MM` or `YYYY`), `number`, `exclude: true`, `reviewed: true` (accept as built), `note` (why; ignored by the script). They survive rebuilds, and any entry marks that file as reviewed so it leaves `review.csv`.

Workflow: run the script, read `review.csv`, add overrides, run again, commit `data/`.

`--cache DIR` keeps the downloaded metadata in `DIR` and reuses it, which is quicker while adding overrides.

### Tests

```bash
python3 -m unittest discover tools
```
