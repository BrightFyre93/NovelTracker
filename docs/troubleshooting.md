# Troubleshooting

## Where things are

- **Data folder:** the app keeps its settings, queue, library index, saved chapters and logs in its data folder under your Windows profile. **Configuration → Diagnostics → Save diagnostics report** prints the exact path.
- **Logs:** `logs/novel-tracker.log` in the data folder (up to three older files of 5 MB each). A job that failed while building its EPUB also leaves a short log in `logs/jobs/`; it is removed when you remove the job. Logs stay on your computer, and passwords, tokens and cookies are removed before anything is written.
- **Uninstalling** keeps this folder, so your queue, library index and settings are still there after a reinstall.

## Asking for help

Open **Configuration → Diagnostics → Save diagnostics report**. The report lists the app and system versions, your settings, how many jobs are in each state, which recent jobs failed (site names only) and the latest log lines. Passwords, tokens and cookies, your Windows account name inside paths, and the part of a web address after “?” are removed. It can still mention site addresses, folder names and file names, so read it before you share it. It is saved only where you choose.

## Downloads and the queue

| What you see | What it means | What to do |
|---|---|---|
| **Failed** with a count in the row | Some chapters used all their retries | Open the warning button to see which chapters and why, then **Retry failed chapters**. Chapters already saved are not fetched again. |
| **Partially completed** | Some chapters are missing, so no EPUB was built | Retry the failed chapters, or **Pack available chapters** (you will see what is missing; the file is named `(incomplete)`). |
| **Paused**, with the verification button | The site asked for a sign-in or a check | Open the verification browser, complete it yourself, then **Resume**. Nothing blocked is saved as a chapter. |
| **Packaging failed** | Every chapter is saved but the EPUB could not be written (a full disk or a folder that cannot be written to are common causes) | Fix the cause, then **Retry packaging offline**. No network is used. |
| **Omitted** in the counts | Chapters left out because the site returned 404 and “omit 404 chapters” is on | They are listed in the failed-chapter details. Turn the setting off and retry if you want them fetched. |

If the app was closed in the middle of a download, unfinished jobs resume when it starts; saved chapters are checked first and only damaged or missing ones are fetched again.

## Chapter lists and sites

- **No chapters found:** try the other parser from the job's parser menu, or the verification browser for sites that need a script to run.
- **Wrong or moved novel address:** use the pencil next to the address on a job that is waiting for review or failed. It scans the new address and keeps your chapter selection where chapter addresses still match.
- **A site is slow:** the app waits between requests to each site and obeys its “retry after” answers. A faster delay in Configuration never goes below the built-in minimum for that site.

## The library

- **Old folders still counted:** the Old and Old Completed folders are only indexed when switched on in Configuration. After turning one off, scan again and its files leave the index.
- **A count looks wrong after moving files:** scan again. Corrections you made follow a moved file when it can be identified safely; if it cannot, you are asked which earlier file it replaces.
- **An EPUB is rejected by Kindle Previewer:** select it in the Library and use **Check / repair**. A repaired copy is saved beside it and the original is left alone.

## The tracker CSV

- **Rows are missing in the picker:** the picker lists rows it skipped or flagged, with the row number and the reason (no name, the wrong number of values, an unclosed quote, a Stable ID used twice). Use the refresh button after editing the file elsewhere.
- **A row shows no source address:** the address is built from the `Slug` and `Found On` columns. A row with neither has no address and needs one typed in.
- **Recording downloads did not change a novel:** the review's “not changed” list says why. The usual reasons are that the row has no Stable ID, that the library has a gap right after the number already recorded, that the library only knows the novel from file names, or that the CSV already says more than the library can prove.
- **The CSV changed while you were reviewing:** nothing is written over it. Rows that still say what you saw are updated and the rest are reported. The previous CSV is kept in the data folder under `tracker-csv-backups`.
