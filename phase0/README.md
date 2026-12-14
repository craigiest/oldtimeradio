# Phase 0: risk tests on the iPhone

This folder is a throwaway test app for SPEC section 9, Phase 0. It is not the radio player. It answers five questions on the real iPhone before the player is built.

## Put it online

GitHub Pages must serve the repository over HTTPS (service workers and installation need HTTPS).

1. On github.com open the repository, then **Settings > Pages**.
2. Under **Build and deployment**, set **Source** to “Deploy from a branch”.
3. Pick the branch that holds this folder and the folder `/ (root)`. Save.
4. After a minute or two the test page is at `https://<user>.github.io/<repo>/phase0/`.

## Install on the iPhone

1. Open the test page URL in Safari.
2. Tap Share, then **Add to Home Screen**, then **Add**.
3. Open **Radio Test** from the Home Screen. Run tests 2, 3 and 4 there, not in Safari.

Check the iOS version in **Settings > General > About** and note it with the results. The version Safari reports to web pages may not match the real one.

## The tests

| # | Question (SPEC 9) | How the page checks it |
|---|---|---|
| 1 | Can JavaScript download an archive.org MP3 across origins, after redirects? | Downloads a 3.7 MB Gunsmoke file with `fetch`, then asks for the first 1 KB with a `Range` header. Pass/fail is automatic. |
| 2 | Does a saved file play in the installed app with no connection, including seeking? | Saves the file two ways: **A** in IndexedDB, played from a blob URL; **B** in Cache Storage, served by the service worker with byte-range (206) answers. You switch on Airplane mode, reopen, and try both. |
| 3 | Does audio continue locked, and do lock screen controls work after a 10-minute pause? | Streams a 29-minute episode (needs internet) with Media Session title, play, pause, ±30 s and scrubbing (`seekto`). A switch compares the skip buttons with previous/next-track buttons. The event log records each lock screen action and survives closing the app. |
| 4 | Is there sound on the first tap in the installed app on iOS 26? | Plays the file saved in test 2 once, right after a fresh launch, so the network plays no part. Records whether `play()` resolved and whether the clock advanced; you say whether you heard sound. Only meaningful on iOS 26. |
| 5 | Does the dial drag smoothly without scrolling the page, and can the listener use it? | Full-screen layout with two dials, shows above and that show's episodes below, each with a black ridged wheel. Uses up to 40 real episode titles per default show, tidied roughly for this test (`sample-episodes.json`). Counts drags, flicks, taps and any page scrolling. |

Each test has Yes/No questions. Answers and the log are kept on the phone until **Clear all results**.

## Send the results

Tap **Share results** at the bottom and send the text (Messages, Mail or Notes), or **Copy results** and paste it.

## Results so far (first run, iPhone 14 Pro, iOS 18)

- Test 1: whole-file download works after the redirect. Range requests come back as the whole file (200), so saving must download whole files.
- Test 2: both A and B play and seek offline.
- Test 3 (rerun with internet): plays, continues locked, lock screen controls work, and the lock screen progress bar scrubs.
- Test 4: first run inconclusive (offline, iOS 18). Second phone (Safari 27.2, so probably iOS 27): sound on the first tap. iOS 26 skipped; the listener's phone is probably on iOS 27.
- Test 5, second phone: drags and flicks fine, but tapping the partly shown titles reported as not working, and no tap reached the dial. Retest skipped for now; the page logs every short touch on the dials if it is run again. Recheck taps on the real Home screen in Phase 2.
- Test 5: worked; window too tall, wheel should be black and raised, and show and episode get separate dials. Changed in this version.
- Lock screen after a 10-minute pause: the controls are gone (second run). Accepted; resuming is done from the app.
- Lock screen: skips moved 30 s but the icon read 10; no scrubbing. `seekto` and a track-button option added.

## Things this page decides for the real app

- Test 1 fails → offline saving cannot work directly; choose streaming only, or a proxy server.
- Test 2: if only A or only B works, the real app uses that way of saving.
- Test 4 fails → the player needs a workaround for silent first play, to be designed from what the log shows.
- Test 5: the flick speeds (`flick2`, `flick3` in `dial.js`) can be tuned from the logged `maxSpeed`.
