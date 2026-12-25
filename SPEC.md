# SPEC: Old Time Radio player for iPhone

## 1. Purpose
A web app that lets an elderly listener play old time radio programs from the Internet Archive (https://archive.org/details/oldtimeradio).

**Listener:** uses an iPhone SE (3rd generation, believed), probably on iOS 27 (not confirmed). Has difficulty with multi-step tasks and memory, small text and icons, and precise tapping. Raw filenames such as `3 Dimension X 1950-04-22 03 ReportOnBarnhouseEffect` are hard for them to process.

**Success test:** from the Home Screen icon, the listener can resume their last program in 2 taps or fewer, with no typing and no reading of filenames.

## 2. Design rules (apply to every listener screen)

### 2.1 Size and layout
- Design for the iPhone SE 3rd generation, portrait: 375 x 667 points. Respect safe areas.
- Everything for choosing and playing is on one screen (the radio's front), which fits without page scrolling.
- Body text 18 px or larger; dial items 20 px, episode dates 18 px. Show and year items are one line. Episode titles may wrap to two lines; a title longer than that ends in "…".
- Tap targets at least 56 x 56 px, at least 12 px apart. Play/Pause at least 96 px across.

### 2.2 Interaction
- Playback and navigation buttons use familiar icons, not words: play, pause, back 30, forward 30 (circular arrows marked "30"), back. Each has a VoiceOver label.
- Actions with no familiar icon keep words: Add, Remove, Export, Import, Delete.
- Two drag gestures for listening: vertical drag on the dials (section 3.0) and sideways drag of the tuning needle (section 3.2). One gesture for the helper: dragging sideways on the speaker grille turns the radio around to Settings, following the finger (section 3.4). No double-tap or pinch.
- Ignore repeat taps on the same control within 600 ms.
- No pop-ups, vanishing toasts, ads, accounts or notifications.
- Error messages are one plain sentence plus one button.

### 2.3 Look: subtly skeuomorphic 1950s tabletop radio
Reference: a 1950s European tabletop radio (the photo supplied during Phase 0). Borrow its materials, not its brand, name or dial markings.
- **Cabinet:** reddish-brown wood grain with rounded corners, around a thin brass trim line and a dark interior.
- **Speaker grille:** light peach-cream with an embossed woven pattern. It carries a gold script "Old Time Radio" logo, set at a slight upward angle near the lower right, like a maker's script badge.
- **Dial windows:** solid ivory, set into the interior. **Wheels:** black bakelite, ridged and raised.
- **Buttons:** cream piano keys in a cream key bed. A pressed key moves straight in (shrinks slightly and its shadow tightens); it does not tilt or drop down. Round ivory buttons only where a key does not fit.
- Starting colors: wood `#8E3F22`, brass `#C9A24F`, interior `#1D130D`, grille `#ECC9A2`, ivory `#F3E9D2`, text brown `#2A1A10`.
- Readable text sits only on solid ivory, cream or solid dark brown, never on the wood or grille texture. Contrast at least 7:1. The logo is decoration, not information, and is exempt.
- Depth from soft highlights and shadows. Keep decoration quiet.
- Textures are CSS or small local files, so they work offline. The logo is a local SVG drawn from the Yellowtail font (Apache License 2.0); no font is loaded at run time. No images or names of real radio brands.

## 3. Screens

### 3.0 The dials
The radio's front has three dials, one above another: show, then year, then episode. They are the only controls for choosing.
- Each dial has a window that shows the selected item centered on one line, with the item above and the item below partly cut off. The show and year windows are the same height; the episode window is a little taller so titles can wrap to two lines. The gap from the last text line of one item to the first text line of the next is the same on all three dials, at both text sizes and every screen width, for one-line and two-line episode titles alike (episode lines are tighter, so episode items get a little more padding), so a two-line title in the middle cuts off more of its neighbors. The shading is a neutral shadow (not the faceplate's brown), a parabola from the center line (opacity grows with the square of the distance from the center): not very dark at the rim, but building soon enough that the items above and below are well obscured. No frame lines: shading at the top and bottom of the window, like the curve of a drum, dims the neighbors.
- Drag up or down on the titles, or on a ridged wheel beside them. The wheel is 56 px wide, brown bakelite with light ridges, lightly shaded at its edges, turning in a dark hole in the case with a small gap all round; the hole's upper edge shades the wheel and its lower lip catches the light; the window is lighter (ivory).
- A dial always comes to rest centered on one item. A drag follows the finger as far as it goes, including outside the window or wheel. A flick coasts, slows down and settles on an item, passing over dimmed (fully played) years.
- Tapping the partly visible item above or below also moves one step, so dragging is never required.
- The list does not wrap around.
- Dragging a dial never starts or stops audio.

### 3.1 The radio's front (the only listening screen)
From top to bottom: speaker grille, tuning scale with time elapsed and time left, show dial, year dial, episode dial, then the keys (back 30, Play/Pause, forward 30). There is no separate player screen.
- **Show dial:** favorite shows, in the order set in Settings. It opens on the last show played.
- **Year dial:** the years the selected show has episodes in, oldest first ("1952"). It lets the listener cross a long run (The Lone Ranger has over 2,000 episodes) in a few steps.
  - For a show sorted by episode number (`groupBy: "number"` in `shows.json`), the items are ranges of 50: "1–50", "51–100", and so on.
  - Episodes with no date (or no number) form a last item, "Undated" (or "Unnumbered").
  - A year in which every episode has been played is dimmed (same colors as a played episode) and shows a check mark. Stepping the dial jumps past dimmed years. They stay visible, and the episode dial can still reach their episodes.
  - Turning the year dial moves the episode dial to that year's episode in progress, or else its first unplayed episode, or else its first episode.
  - Turning the episode dial into another year moves the year dial to match, without the jump-past rule.
- **Episode dial:** the selected show's episodes in broadcast order, oldest first. When the show changes, it moves to that show's episode in progress, or else its next unplayed one, and the year dial follows.
- Each episode item: title (up to two lines), then date as mm/dd/yy ("04/22/50"; "04/50" when the day is unknown; "1950" when only the year is known). VoiceOver reads the date in full.
  - Played: filled all the way with the same color as the partly played fill, much lighter text (about 2.9:1 contrast: clearly de-emphasized, still legible) and a check mark. Played when it plays to the end, or is paused in its last 30 seconds; while it plays through those seconds it still shows its progress.
  - Partly played: background filled from the left in proportion to the amount heard, growing as it plays (every 5 seconds).
  - Saved for offline: a small arrow-into-tray mark before the date; VoiceOver adds "saved".
- **The scale and keys refer to the episode centered in the episode window.** If it is the episode loaded in the player, they show it live. Otherwise the scale shows its saved place, back 30 and forward 30 are disabled, and Play starts it (the episode playing before stops). The lock screen controls always control the loaded episode.
- **While a program plays (or loads), the dials cannot be turned.** They show the program playing; a soft light seems to sit behind the centered item of each window, and their wheels dim. Pause to choose another. If the dials were moved while paused and play is resumed (from the lock screen, say), they turn back to the program playing.
- Play/Pause: plays, pauses or resumes the centered episode. Tapping the centered episode title starts it too (not while the dials are locked). When an episode plays to the end, or is paused in its last 30 seconds, "Finished" shows for two seconds (Play still resumes a paused one), then the dials move to the next episode (nothing starts, unless Keep playing is on). After the last episode of a show they stay on it, showing "Finished".
- Status (Loading…, Playing, Paused, Finished, Played) shows between the times. Paused in the last 30 seconds shows Finished. A finger or key on a locked dial shows "Pause to change" in red for two seconds, pulsing once a second as if lit from behind (steady with Reduce Motion). An error shows as one sentence over the scale; Play is then the one button (it tries again).
- Speaker fabric fills the decorative area; it is the first thing to shrink on a small screen.

### 3.2 Tuning scale
- Progress shown as a needle in a window, like a radio's tuning scale. Minute marks with numbers: every 5 minutes up to 45 minutes long, 10 up to 90, 15 up to 2 hours, then every half hour ("1:30") with marks every 5 minutes, so there are never more than about 8 numbers. Drag the needle sideways to move through the episode (scrub). Only the loaded episode's needle can be dragged.
  - The needle's touch area is at least 56 px wide and the full height of the window.
  - While dragging, show the time the needle points to in large text.
  - When a scrub ends, a fainter needle stays at the old position. Tapping it returns to that point and removes it.
  - The fainter needle goes away after another scrub, after 20 seconds of playback, or when the episode changes (including turning the episode dial away).
  - If the two needles overlap, a tap there returns to the old point and a drag scrubs.
  - Scrubbing works while paused and does not start or stop audio.

### 3.4 Settings (the back of the radio)
Dragging sideways on the speaker grille turns the radio around by hand to its back: dark hardboard with vent holes and a paper label. The radio follows the finger, a drag across the full width being half a turn, in the direction of the drag. Let go past edge-on (half the width), or with a quick flick, and it finishes turning; let go sooner and it falls back, so a stray touch only rocks it. A drag anywhere on the back turns it around again the same way; a drag that starts on a button does not press it, and an up-and-down drag scrolls the list. With Reduce Motion the radio does not move with the finger: it turns at once on letting go, by the same rule. There is no Done button. Audio keeps playing. The back turns to the front by itself after a minute without a touch, and the radio reopens on its front after being away (another app, or the screen off) for half a minute or more; a shorter absence, such as choosing a backup file to import, leaves the back as it was.

The turn: the radio turns as a wooden box with depth, in perspective, over a black background: the side turning away grows smaller, the side turning in grows larger, the cabinet's wooden side passes by mid-turn, and the radio is drawn back a little while it turns. Each frame only the sides of the box facing the viewer are drawn, so nothing shows mirrored.
At the top of the back, fixed above the labels (which scroll), is a guarded switch, with the heading "Settings" in gold on the board to its right: it is like a car's covered toggle switch: a chrome bat lever through a threaded collar on a large hex nut, on a black mount, on a brushed metal plate marked ON and OFF, under a red moulded cover hinged at the top. Lever and cover are worked out as 3D shapes in js/guard.js and drawn in perspective into an SVG, farthest first, choosing each frame which side of each panel faces the viewer, so nothing relies on the browser's 3D transforms (the lever, a chrome bat widening to a big rounded end, sticks out of the plate, tipped toward ON or OFF; the cover, modelled on a real one, has a top with rounded edges rising toward its free end and running on past the legs as a hood whose front edge hangs down for a fingertip to lift, side walls shaped with a shoulder and a dip, and under the hood an end wall split by a slot into two legs that stand either side of the nut; closed, it covers the whole lever, pushed away from the hinge through the slot and under the hood; it turns on a pin high at its hinge end, held by black tabs, and opens to a little past straight out), with, centered under the heading, a smoked window reading "Enabled" in dark letters, barely visible until the window lights from behind while settings can be changed (VoiceOver hears "Settings disabled" or "Settings enabled"). There are no directions, since someone who cannot work the switch should not be changing settings, and no label explaining how to turn the radio. Everything on the back is locked (dimmed, and taps do nothing; the labels still scroll and the radio still turns) until the cover is flicked up and then the switch is flicked up. A tap on either does nothing. Flicking the switch down, or the cover down (which pushes the switch down), locks it again, and so does turning the radio to its front, by hand or when the back has been left alone. Keys: Enter or Space on the cover, then on the switch.

The back is a scrolling stack of paper labels. Every control is a piano key at least 56 px tall, except the two number settings, which are small dials like the front's (a window and a ridged wheel; drag, tap the number above or below, or use arrow keys). A dial's choice takes effect once it has rested for about a second, so stepping down and back up does not delete a saved program and fetch it again.
- **Shows on the radio:** the favorites in dial order. Each has a handle (three lines, 56 px) to drag it up or down; the other shows make room, and the list scrolls when the show is carried near its top or bottom. Arrow keys on the handle do the same for VoiceOver and keyboards. Each also has Reset and Remove (the last show cannot be removed). Changes reach the show dial at once; if the show on the dial is removed, the dial moves to the first show.
  - Reset asks in place, "Mark every Suspense episode as not played?", with Reset and Keep. It erases that show's progress and its last episode; if one of its episodes is loaded, it stops.
- **More shows:** the rest of the program list, grouped by genre (each genre name in light letters on a dark band across the card), each with Add (added shows go to the end of the dial). "Every show is on the radio." when there are none.
- **Where the programs come from:** a short note that every program is a recording kept by the Internet Archive, many gathered by the Old Time Radio Researchers and the rest shared by other collectors, with two links that open in Safari: the Internet Archive (https://archive.org/) and its Old Time Radio collection (https://archive.org/details/oldtimeradio).
- **Text on the radio:** Size, Standard (the default) or Larger: the show, year and episode windows' text, the scale's numbers (in a slightly taller scale, spaced further apart when they would crowd), and the elapsed time, status and time left under the scale, are a quarter larger (dial items 25 px), the windows taller in proportion; air dates stay 18 px; the keys and Settings are unchanged. Dates, Show (the default) or Hide: hidden, the episode dial shows titles only (a saved program keeps its mark), titles take the room, and VoiceOver does not read the date. Both kept in backups.
- **Finished episodes:** how many finished episodes of each show stay on the episode dial, on a dial: 1 (the default) to 10, or All. With a number N, the episode dial leaves out played episodes, and the year dial years with none left, except for each show's N most recently finished episodes (by when each record last changed), which stay, with their check marks; when another episode of that show is finished, the oldest of them goes. The episode just finished also stays until the dials move on. Help line: "The episode dial leaves out finished episodes, except the N finished last in each show." (N = 1: "the one"). When every episode of a show is finished, the episode dial ends, below those last finished episodes, in a note: "Every episode is finished. Settings can show them." The show opens centered on the note. All: every finished episode stays, with check marks, and fully played years are passed over. Kept in backups.
- **Keep playing:** how many programs play by themselves after one ends, on a dial: Off (the default), 1 to 10. On, when a program plays to its end the next episode of the show starts by itself (after "Finished" shows for two seconds; at once with the screen off or the radio in the background), until that many have played after the one the listener started; then the radio stops as usual. Pressing Play or pausing starts the count again. After a show's last episode it stops. Kept in backups.
- **Moving within a program:** On (the default) or Off. Off: the needle cannot be dragged and shows no return needle, the back 30 and forward 30 keys are removed (Play fills the key bed), and the lock screen offers only play and pause. Kept in backups.
- **Move to a new phone:** Export and Import (section 6). The instructions name the file, with today's date ("radio-backup-2026-12-15.json").
- **Updates:** "Version N. The radio is kept on this phone, so it opens without the internet." Check for update asks the web site: "This is the newest version.", "No internet. Try again later.", or "A new version is ready." with Update now, which pauses any program (saving its place) and starts the radio again on the new version. A new version found in the background also shows as ready here.
- **Saved programs:** "Programs saved on this phone play even when the internet is out." and the mark they carry; How many to save for each show, on a dial: Off, 1 (default), 2, 3 or 4, counting only episodes not yet started, with a line under the keys saying what the choice means ("Nothing is saved: programs play only with the internet.", or with copies left "Nothing new is saved. Programs already saved still play until you delete them." / "The next N programs you have not started. A program you have started is saved too, and does not count."). A change takes effect only once the radio is turned to its front: nothing is saved or deleted while the back is showing (a download already under way finishes), except by Delete saved programs. Then raising the number saves more, and lowering it deletes the extra copies. 0 stops saving, and copies already saved still play until deleted. "N programs saved, X MB." ("Saving another now." while one downloads); Delete saved programs, confirmed in place. Kept in backups (older backups: Off becomes 0, "after it" n becomes n, at least 1).

## 4. Playback behavior
- When an episode ends: mark it played and **stop**, unless Keep playing is on (section 3.4). The player shows "Finished"; the Play button then plays the next episode.
- Resume from the saved position minus 5 seconds.
- Save position every 5 seconds and on pause, `visibilitychange` and `pagehide`.
- An episode counts as played on `ended`, or when paused within its last 30 seconds.
- Use one plain `<audio>` element. Do not route audio through Web Audio (`AudioContext`), which can stop sound when the iPhone locks.
- Playback must continue with the screen locked. Set Media Session metadata (show, title) and handlers for play, pause, seek back 30, seek forward 30, and seek to a position (so the lock screen progress bar can be dragged); the seek handlers only while Moving within a program is On. Keep the position state current. Re-register them on `playing` and `visibilitychange`.
- After a phone call or other interruption, show the Play button in the correct state; never show "playing" when there is no sound.
- After about 10 minutes paused, iOS removes the lock screen controls (seen in Phase 0, iOS 18). That is accepted: to resume, the listener opens the app, which must open on the paused episode with the correct position, so one tap on Play resumes it.
- There is no volume control in the app. Use the phone's side buttons.

## 5. Offline (internet is sometimes unreliable)
- Installable PWA. The app shell and catalog work with no connection.
- For each favorite, save the next N episodes not yet started, from the one the show opens on (N set in Settings, default 1; 0 saves nothing), plus the episode in progress, which does not count. An episode counts as started once it is loaded in the player, so starting one with N = 1 saves the next one. Delete a copy once played (after another episode is loaded), when its show leaves the radio, or to make room for one wanted more. Otherwise keep it, so moving around offline never loses saved programs.
- Download whole files (archive.org's file servers ignored Range requests in Phase 0). Download one file at a time, only while the app is open. Do not rely on background download.
- Prefer a saved copy over streaming. Saved copies are in Cache Storage (`radio-audio`, `saved/<episode key>`); `sw.js` plays them back with byte ranges, so seeking works (Phase 0 test 2, method B).
- Cap saved audio at 500 MB; save the most recently used shows first. Handle quota errors silently and keep streaming.
- Request persistent storage (`navigator.storage.persist()`).
- Offline with an unsaved episode: "No internet. Choose a program with the saved mark." with a button to the list.
- If a stream stalls, retry 3 times, keeping the position, before showing an error.

## 6. Progress, export and import
- Store favorites, order, per-episode position and played state in IndexedDB, on the device only.
- Key episodes by `archive identifier + filename`, so catalog updates do not lose progress.
- Export: a JSON file `radio-backup-YYYY-MM-DD.json` (`app: "oldtimeradio"`, `schemaVersion`, `exported`, `state` with favorites, lastShow and lastEpisode, and `progress` records), offered through the share sheet (file download as fallback). No audio. The file is prepared when the back is shown and after each change there, because the share sheet must open straight from the tap.
- Import: file picker, validate, then in place: "This will replace the programs and progress on this phone. The backup has N episodes started, M played." with Replace and Cancel. Replacing is one database transaction (all or nothing); the radio then restarts. A bad file changes nothing and says why in one sentence ("This file is not a radio backup."). Shows the program list no longer has are dropped from favorites.

## 7. Catalog
The app never searches archive.org at run time, and never builds catalog entries itself. The catalog is made in advance and served with the app; a show can be offered in Settings only once the script has built it. A script in the repo (`tools/build-catalog`) reads `https://archive.org/metadata/<identifier>` and writes static JSON that is committed to the repo.

**Files:** `data/shows.json` (id, name, genre, grouping for the year dial, source identifiers, episode count) and `data/<show-id>.json` (episodes: identifier, filename, title, air date, duration, size). Load a show's file only when needed.

**Script rules:**
- One MP3 per episode; skip PDFs, images, text and duplicate formats.
- Build a readable title: remove show name, date, episode number and extension; split `ReportOnBarnhouseEffect` into "Report on Barnhouse Effect"; fix underscores.
- Parse the date from the filename or metadata. If unknown, show no date and sort by episode number.
- Remove duplicate broadcasts. Keep multi-part stories in order.
- A show may draw on several archive items.
- Write `data/review.csv` listing every title it could not parse cleanly. Corrections go in `data/overrides.json`, which survives rebuilds.
- Fail if an identifier returns no playable files. Never guess an identifier.

**Default favorites:** Superman, The Lone Ranger, Suspense, Gunsmoke, Philip Marlowe, Ranger Bill, Abbott and Costello.

**Vetted list by genre** (verify a complete, good-quality source for each; drop and report any without one):

| Genre | Shows |
|---|---|
| Mystery and suspense | Suspense, The Whistler, Inner Sanctum, Escape, CBS Radio Mystery Theater, The Shadow, I Love a Mystery |
| Detective and police | Philip Marlowe, Yours Truly Johnny Dollar, Richard Diamond, Boston Blackie, Let George Do It, Nero Wolfe, Sam Spade, Sherlock Holmes, Dragnet, This Is Your FBI, Calling All Cars, Broadway Is My Beat, Nick Carter |
| Western | Gunsmoke, The Lone Ranger, The Six Shooter, Tales of the Texas Rangers, Have Gun Will Travel, Wild Bill Hickok |
| Comedy | Abbott and Costello, Jack Benny, Fibber McGee and Molly, The Great Gildersleeve, Our Miss Brooks, Lum and Abner, Burns and Allen, Phil Harris and Alice Faye, Fred Allen, The Life of Riley, Father Knows Best, My Favorite Husband |
| Adventure and family | Superman, Ranger Bill, Dangerous Assignment, Challenge of the Yukon, Speed Gibson |
| Science fiction | Dimension X, X Minus One |
| Drama | Lux Radio Theatre, Theater Five, Cavalcade of America, Screen Guild Theater, Dr. Christian |
| Sports | Classic Baseball |
| Variety | Command Performance |

The genres of the 21 shows added last (Lum and Abner through Command Performance) were assigned by Claude; the list named only the shows and their archive.org items.

**Identifiers seen on archive.org** (check contents before use; the full list in use is `data/sources.json`): `OTRR_Gunsmoke_Singles`, `OTRR_Suspense_Singles`, `OTRR_Philip_Marlowe_Singles`, `OTRR_LoneRanger_Singles`, `OTRR_Ranger_Bill_Singles`, `OTRR_Abbott_Costello_Singles`, `Superman_page01` (Superman is split across several `Superman_pageNN` items). Jack Benny is split by season (`OTRR_Jack_Benny_Singles_1932-1934` … `_1954-1955`). Fibber McGee and Molly has no Old Time Radio Researchers item; it uses `fibber-mc-gee-and-molly`, a curated 1,254-episode collection (Monitor fragments, the 1931 Smackout show and the 1980s interviews are excluded). CBS Radio Mystery Theater uses `cbsrmt-74-02-08-33-conspiracy-to-defraud` (the complete series, 1,399 episodes). Our Miss Brooks uses `Our_Miss_Brooks_190_Episodes` (about 9 MB an episode) rather than `OTRR_Our_Miss_Brooks_Singles` (about 71 MB an episode, 320 kbps); its titles were checked by date against the OTRR item's titles. Classic Baseball uses `cbotrarchive` (CBOTR, Classic Baseball on the Radio: whole game broadcasts 1934–1974, about 2½ hours each), plus games from `vintagebaseballradio` only on days CBOTR has no broadcast (`addOnly` in `sources.json`); `classicmlbbaseballradio` is contained in `vintagebaseballradio` and is not used. Fred Allen (`otr_fredallen`) keeps only his own programs: the item's guest spots on other shows, tributes and clips are excluded. Dangerous Assignment leaves out four files with short DOS names and no title or date.

## 8. Technical
- Static site: HTML, CSS and vanilla JavaScript. No backend, no framework, no required build step to serve.
- Hosted on GitHub Pages over HTTPS. Portable to any static web server: relative URLs only (including manifest and service worker scope), no GitHub-specific features.
- Audio URL: `https://archive.org/download/<identifier>/<URL-encoded filename>`.
- No analytics, cookies or third-party scripts.
- Service worker (`sw.js`): keeps the page, code, look and every program list (about 5 MB) so the radio opens with no internet; sound is never stored by it. Updates apply on next launch or Update now in Settings, never during playback, and must not erase saved data.
- README: deploy to GitHub Pages, move to another server, rebuild the catalog, install on the iPhone.

**Install note:** add the app to the Home Screen first, then set favorites inside the installed app. Do not assume data set up in Safari carries over.

## 9. Build order
**Phase 0: prove the risks on a real iPhone before building the UI.** Report results and stop if any fail.
1. Can JavaScript `fetch` an archive.org MP3 from another origin (CORS, including after redirects)? Offline saving depends on this. If not, propose options (streaming only, or a proxy on a server) and ask.
2. Does a saved file play in the installed app with no connection, including seeking?
3. Does audio continue with the screen locked, and do lock screen controls still work after a 10-minute pause?
4. Does sound actually come out on the first tap in the installed app on iOS 26? A reported WebKit bug (https://bugs.webkit.org/show_bug.cgi?id=295518, not verified) has `audio.play()` succeeding silently there.
   *Result:* sound on the first tap on a phone with Safari 27.2 (probably iOS 27). Not tested on iOS 26; skipped because the listener's phone is probably on iOS 27.
5. Does the dial drag smoothly on the listener's iPhone SE without scrolling the page? Can the listener use it comfortably?

**Phase 1:** catalog script and the default shows.
**Phase 2:** the radio's front (show, year and episode dials, tuning scale, keys), progress.
**Phase 3:** Settings, export and import.
**Phase 4:** offline saving.
**Phase 5:** remaining vetted shows.

## 10. Acceptance tests (on an iPhone)
- Resume the last program from the Home Screen in 2 taps or fewer.
- Close the app mid-episode; reopen; position is within 10 seconds.
- Episode ends; nothing else starts.
- A sideways drag on the speaker grille turns the radio with the finger; let go before edge-on and it falls back to the front, past edge-on (or with a flick) and it finishes turning to Settings.
- Airplane mode: the app opens and a saved episode plays.
- Export, erase the app's data, import: favorites and progress match.
- On an iPhone SE, the radio's front fits without page scrolling; no control is cut off or overlapping.
- The listener can move to another show by dragging and by tapping, and play it.
- No screen shows a raw filename.

## 11. Assumptions to confirm
- The radio opens on the last show and episode played, so one tap on Play resumes it.
- Shows and episodes have separate dials on the same screen (decided after Phase 0). Choosing and playing share one screen (decided in Phase 2 testing).
- The phone is an iPhone SE 3rd generation, probably on iOS 27 (check Settings > General > About).
- Resume rewinds 5 seconds.
- Offline keeps 1 not-yet-started episode per favorite by default (plus the one in progress), 500 MB at most.
- English only; no sleep timer; no search.
- The fainter "return" needle lasts 20 seconds of playback after a scrub.
- Cellular data use is acceptable. Confirmed: Safari on iPhone does not tell web pages whether they are on Wi-Fi or cellular (no `navigator.connection`), so there is no Wi-Fi-only saving.
