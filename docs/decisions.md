# Design decisions

Short records of the choices that are not obvious from the code. Each says what was decided and why.

## 1. Chapters are saved one at a time, on disk

A download job fetches each chapter and saves it as its own artifact in the app's data folder: the chapter text once, and any images as binary files beside it (not embedded as base64). Each artifact is recorded with its size and hash.

- A failure, a cancel or a restart keeps every chapter that was already validated. On restart the app checks the artifacts by size and hash (it does not re-read the text), and only chapters that are missing or damaged are fetched again.
- Packaging reads the artifacts from disk and streams them into the EPUB, so memory use does not grow with the number of chapters. A 10,000-chapter book with images was packaged with the packaging worker's heap capped at 256 MB.
- Artifacts carry a version number, so a job started by an older build can still be read.

## 2. SQLite for the queue and the library index

The queue (with per-chapter state) and the library index live in SQLite, using Node's built-in `node:sqlite`. It loaded in Electron without flags or warnings and needs no native rebuild when Electron is upgraded.

- The library index has to cope with thousands of novels and about two files each, which does not fit in one JSON document. A scan reuses stored metadata for files whose path, size and modified time are unchanged, and writes only what changed.
- Settings stay in JSON.
- Moving from the older JSON files is a one-time, idempotent import. The old file is kept as `*.pre-sqlite.bak` first, and the import does not continue if that copy fails.

## 3. A job that fails after fetching is `packaging-failed`

When every chapter is saved but building the EPUB fails, the job enters its own state, `packaging-failed`, not `partially-completed`. It is a local problem that should not happen, so it writes a capped, redacted per-job log (error, stack, free disk space, paths, options, failed chapters) and never retries by itself in a loop. "Retry packaging offline" rebuilds from the saved chapters and makes no network requests.

A job with failed chapters is `partially-completed`. It never packages by itself. "Pack available chapters" asks for confirmation, lists what is missing, and names the file with `(incomplete)` so a complete EPUB is never overwritten by a partial one.

## 4. The browser is visible and the user drives it

Some sites need a sign-in, a consent click or a human check. Browser assist opens a visible Chromium window and the user completes that step.

- The app does not automate or bypass a CAPTCHA or an access control, and a page that looks like a challenge is never saved as a chapter: the job pauses instead.
- Cookies stay in the app's own browser profile. They are not copied to the HTTP client. "Clear browser session" removes them.
- Browser requests go through the same per-domain limiter as normal requests, and at most two tabs are open at once, counting the visible one.
- Playwright is kept for this and for the Chromium that ships with the installer.

## 5. Network safety

- A page, chapter or image address must resolve to a public address. `localhost`, `*.localhost`, `*.local`, loopback, private (10/8, 172.16/12, 192.168/16), link-local, carrier-grade NAT, documentation and benchmarking ranges, multicast and the IPv6 equivalents are refused.
- Page redirects are followed by the app itself, at most five hops, and every hop is checked against the same rule before it is requested.
- All requests for a site share one limiter. The delay is the larger of the configured delay and a built-in floor for that site, and a `Retry-After` response sets a cooldown for the whole site. A faster configured delay cannot go below the floor.
- Timeouts for connecting and for reading a response are configurable, and retries use exponential backoff with jitter. A 404 or an access-denied page is not retried.

## 6. AZW3 and Calibre

There is no AZW3 conversion and no Calibre. Native AZW3 output was judged not worth its size and risk, and the EPUB output is what Send-to-Kindle needs. Existing AZW3 files are still indexed, by file name and file information only, so they count towards coverage. Their contents are never read.

## 7. The tracker CSV is shared with the Android app

The CSV is the Android app's file, so Windows follows its schema exactly and changes as little as possible.

- It is read and written with a parser that keeps every cell's original text, quoting, line endings and byte-order mark. A row that is not changed is written back byte for byte, and a changed row differs only in the cells that were changed. This was checked by reading a real export and writing it back identically.
- Reading never fails because of one bad row. A row with no name, with the wrong number of values, with an unclosed quote or with a Stable ID shared with another row is skipped or flagged and listed with its row number.
- A source address is taken from the `URL (com)` / `URL (net)` columns when present, otherwise built from `Slug` and `Found On` (and `Preferred Source` for the order).
- Recording downloads is a reviewed action. It only raises `Downloaded Through Chapter`, only through chapters the library has verified (read from the file or corrected by the user, never from a file name) with none missing after the current value, and only for rows that have a unique Stable ID. It sets `Downloaded Set By` to `windows`, sets `Edited At` so the Android merge import takes the row, keeps a copy of the CSV first, and re-reads the file before writing so an edit made elsewhere is never overwritten.
- It never writes a Stable ID, never lowers a count, and does not touch Converted or Sent.

## 8. Book identifiers

`dc:identifier` is a hash of the source address and the first and last included chapters. Rebuilding the same range gives the same identifier and different ranges of one novel get different ones. A merged book hashes the sorted identities of its source files with its first and last chapters. Each new EPUB also contains a small `META-INF/noveltracker.json` with its book id, source address hash, volume and chapter list, which the library scan reads before looking at the contents.

## Choices made while building

- **Parser override:** choosing a parser applies to the chapter list only. Chapter text always uses the shared extractor.
- **Job settings:** each new job saves the EPUB output options it was queued with (style sheet, language, filename template, generated pages, image options, chapter limit, identifier seed) and the 404 policy. Changing Configuration later does not change jobs already queued. Limits such as concurrency, request delays, timeouts, retry attempts and the refresh interval are read from Configuration when the work runs.
- **Generated pages:** the novel information page is always included. The chapter list page is optional and off by default. The navigation document is always present.
- **Images:** transparency is kept (an image with transparency stays PNG even when JPEG is chosen). Animated GIF and PNG stay animated unless flattening is turned on. Animated WebP becomes an animated GIF, since Kindle Previewer rejects WebP, and plain WebP becomes JPEG (or PNG when it has transparency). Covers smaller than Kindle's minimum are placed on a larger canvas.
- **SVG:** an SVG image is never embedded as SVG. It is converted to a PNG with transparency (at most 2 MB and 2,000 pixels, and files with entity declarations are refused).
- **Unexpected errors:** an unhandled promise rejection is logged and the app continues. An uncaught exception shows an error box and closes the app so nothing further is written.
- **Splitting:** a book over the chapter limit is split into sequential volumes. Nothing is truncated and each finished volume is kept and reused on retry.
