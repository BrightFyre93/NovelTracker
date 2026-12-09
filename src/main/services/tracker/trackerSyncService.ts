import { copyFile, mkdir, readdir, rm } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import type {
  LibraryFileRecord,
  TrackerSyncApplyResult,
  TrackerSyncPreview,
  TrackerSyncRequest
} from '../../../shared/contracts'
import { planDownloadedSync, type SyncRow } from '../../../shared/trackerSyncPlan'
import { atomicWriteFile } from '../atomicFile'
import { serializeCsvTable, setCsvCell } from './csvTable'
import {
  readTrackerCsvSnapshot,
  sameFingerprint,
  trackerCell,
  type TrackerCsvSnapshot
} from './trackerTable'

const DOWNLOADED_COLUMN = 'downloaded through chapter'
const SET_BY_COLUMN = 'downloaded set by'
const EDITED_AT_COLUMN = 'edited at'
/** The value the schema reserves for a count set from the Windows app. */
const SET_BY_WINDOWS = 'windows'
const MAX_LISTED_SKIPS = 100
const KEEP_BACKUPS = 10

export interface TrackerSyncDeps {
  /** The library's files with the user's corrections applied. */
  readLibraryFiles: () => Promise<LibraryFileRecord[]>
  /** Where the copy of the CSV from before each write is kept. */
  backupDirectory: string
  now?: () => Date
}

function parseDownloaded(text: string): number | null {
  if (text === '') return 0
  return /^\d{1,7}$/.test(text) ? Number(text) : null
}

/** The timestamp format of the Edited At column: UTC, whole seconds. */
function formatEditedAt(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function requireColumns(snapshot: TrackerCsvSnapshot): {
  downloaded: number
  setBy: number
  editedAt: number | undefined
} {
  const downloaded = snapshot.columns.get(DOWNLOADED_COLUMN)
  const setBy = snapshot.columns.get(SET_BY_COLUMN)
  if (downloaded === undefined || setBy === undefined) {
    throw new Error(
      'The tracker CSV has no "Downloaded Through Chapter" or "Downloaded Set By" column, so downloads cannot be recorded in it. Export the CSV again from the Android app.'
    )
  }
  return { downloaded, setBy, editedAt: snapshot.columns.get(EDITED_AT_COLUMN) }
}

function syncRows(snapshot: TrackerCsvSnapshot): SyncRow[] {
  return snapshot.rows.map((row) => ({
    stableId: row.stableId,
    rowNumber: row.rowNumber,
    name: trackerCell(snapshot, row, 'Name of Series'),
    slug: trackerCell(snapshot, row, 'Slug'),
    current: parseDownloaded(trackerCell(snapshot, row, 'Downloaded Through Chapter')),
    setBy: trackerCell(snapshot, row, 'Downloaded Set By'),
    wellFormed: row.wellFormed,
    duplicateId: row.duplicateId
  }))
}

export function createTrackerSyncService(deps: TrackerSyncDeps) {
  const now = deps.now ?? (() => new Date())

  /** Works out what the library can record in the CSV, without changing anything. */
  async function preview(csvPath: string): Promise<TrackerSyncPreview> {
    const snapshot = await readTrackerCsvSnapshot(csvPath)
    requireColumns(snapshot)
    const plan = planDownloadedSync(syncRows(snapshot), await deps.readLibraryFiles())
    return {
      csvPath,
      fingerprint: snapshot.fingerprint,
      proposals: plan.proposals,
      skipped: plan.skipped.slice(0, MAX_LISTED_SKIPS),
      skippedCount: plan.skipped.length,
      upToDateCount: plan.upToDateCount,
      unmatchedLibraryNovels: plan.unmatchedLibraryNovels
    }
  }

  async function keepNewestBackups(stem: string): Promise<void> {
    const names = (await readdir(deps.backupDirectory))
      .filter((name) => name.startsWith(`${stem}-`) && name.endsWith('.csv'))
      .sort()
      .reverse()
    for (const name of names.slice(KEEP_BACKUPS)) {
      await rm(join(deps.backupDirectory, name), { force: true })
    }
  }

  /**
   * Writes the changes the user approved. The CSV is read again first, and a
   * change is written only if its row is still there, still says what the user
   * saw, and the library still supports it; anything else is reported, never
   * forced. Only three cells of a changed row are touched, every other byte of
   * the file stays as it was, and a copy of the CSV is kept before the write.
   */
  async function apply(
    csvPath: string,
    request: TrackerSyncRequest
  ): Promise<TrackerSyncApplyResult> {
    const snapshot = await readTrackerCsvSnapshot(csvPath)
    const columns = requireColumns(snapshot)
    const csvChangedSinceReview = !sameFingerprint(snapshot.fingerprint, request.fingerprint)

    // What the library supports right now, so an approved value can never go beyond it.
    const plan = planDownloadedSync(syncRows(snapshot), await deps.readLibraryFiles())
    const supported = new Map(plan.proposals.map((proposal) => [proposal.stableId, proposal]))

    const stamp = now()
    const skipped: TrackerSyncApplyResult['skipped'] = []
    let applied = 0
    for (const change of request.changes) {
      const rows = snapshot.rows.filter((row) => row.stableId === change.stableId)
      const row = rows.length === 1 ? rows[0] : undefined
      const name = row ? trackerCell(snapshot, row, 'Name of Series') : change.stableId
      const skip = (message: string): void => {
        skipped.push({ stableId: change.stableId, name, message })
      }

      if (!row) {
        skip(rows.length === 0 ? 'The row is no longer in the CSV.' : 'Several rows now share this Stable ID.')
        continue
      }
      if (!row.wellFormed) {
        skip('The row does not have the same number of values as the header.')
        continue
      }
      const currentText = (row.record.cells[columns.downloaded] ?? '').trim()
      const current = parseDownloaded(currentText)
      if (current !== change.expectedCurrent) {
        skip(
          `The row now says ${currentText || 'nothing'} instead of ${change.expectedCurrent}, so it changed after the review.`
        )
        continue
      }
      const proposal = supported.get(change.stableId)
      if (!proposal || proposal.current !== current) {
        skip('The library no longer supports a change for this row.')
        continue
      }
      if (!Number.isInteger(change.newValue) || change.newValue <= current || change.newValue > proposal.proposed) {
        skip(`${change.newValue} is not an increase the library can prove (up to ${proposal.proposed}).`)
        continue
      }

      setCsvCell(row.record, columns.downloaded, String(change.newValue))
      setCsvCell(row.record, columns.setBy, SET_BY_WINDOWS)
      if (columns.editedAt !== undefined) {
        // The Android merge keeps the row with the newer Edited At, so this row must be newer than before.
        const before = Date.parse((row.record.cells[columns.editedAt] ?? '').trim())
        const editedAt = Number.isNaN(before) ? stamp : new Date(Math.max(stamp.getTime(), before + 1000))
        setCsvCell(row.record, columns.editedAt, formatEditedAt(editedAt))
      }
      applied += 1
    }

    if (applied === 0) return { applied: 0, skipped, csvChangedSinceReview, backupPath: '' }

    const output = Buffer.from(serializeCsvTable(snapshot.table), 'utf8')

    // Nothing may have touched the file since it was read; if it did, write nothing.
    const latest = await readTrackerCsvSnapshot(csvPath)
    if (!sameFingerprint(latest.fingerprint, snapshot.fingerprint)) {
      throw new Error(
        'The tracker CSV changed while Windows was preparing the update, so nothing was written. Review the changes again.'
      )
    }

    await mkdir(deps.backupDirectory, { recursive: true })
    const stem = basename(csvPath, extname(csvPath))
    const timestamp = formatEditedAt(stamp).replace(/[-:]/g, '').replace('T', '-').replace('Z', '')
    const backupPath = join(deps.backupDirectory, `${stem}-${timestamp}.csv`)
    await copyFile(csvPath, backupPath)

    // The same atomic write the rest of the app uses: a temporary file in the same folder, then a
    // rename that is retried while another program (antivirus, a spreadsheet) briefly holds the file.
    try {
      await atomicWriteFile(csvPath, output)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(
        `The tracker CSV could not be updated (${reason}). Close it in any other program and try again. Nothing was changed.`
      )
    }
    await keepNewestBackups(stem).catch(() => undefined)

    return { applied, skipped, csvChangedSinceReview, backupPath }
  }

  return { preview, apply }
}
