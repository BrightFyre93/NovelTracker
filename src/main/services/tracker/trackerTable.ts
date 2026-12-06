import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import type { TrackerCsvFingerprint, TrackerCsvIssue } from '../../../shared/contracts'
import { isBlankRecord, parseCsvTable, type CsvRecord, type CsvTable } from './csvTable'

const MAX_TRACKER_CSV_BYTES = 50 * 1024 * 1024

export interface TrackerRow {
  record: CsvRecord
  /** The row number a spreadsheet shows: the header is row 1. */
  rowNumber: number
  /** The Stable ID cell as written, or '' when the row has none. */
  stableId: string
  /** The row has exactly as many cells as the header. Rows that do not are never edited. */
  wellFormed: boolean
  /** More than one row has this Stable ID. */
  duplicateId: boolean
}

export interface TrackerCsvSnapshot {
  path: string
  fingerprint: TrackerCsvFingerprint
  table: CsvTable
  header: CsvRecord
  /** The 0-based column of each header name, lower-cased. When a name repeats, the first column wins. */
  columns: Map<string, number>
  /** The non-blank rows after the header, in file order. */
  rows: TrackerRow[]
  issues: TrackerCsvIssue[]
}

export function fingerprintOf(buffer: Buffer, modifiedMs: number): TrackerCsvFingerprint {
  return {
    size: buffer.length,
    modifiedMs,
    sha256: createHash('sha256').update(buffer).digest('hex')
  }
}

export function sameFingerprint(left: TrackerCsvFingerprint, right: TrackerCsvFingerprint): boolean {
  return left.sha256 === right.sha256 && left.size === right.size
}

/** The cell of `row` under the header `name` (compared without case), trimmed; '' when absent. */
export function trackerCell(snapshot: TrackerCsvSnapshot, row: TrackerRow, name: string): string {
  const index = snapshot.columns.get(name.toLowerCase())
  return index === undefined ? '' : (row.record.cells[index] ?? '').trim()
}

export function parseTrackerCsv(
  path: string,
  buffer: Buffer,
  modifiedMs: number
): TrackerCsvSnapshot {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) {
    throw new Error(
      'The tracker CSV is saved as UTF-16. Save it as UTF-8 (the Android app exports UTF-8) and try again.'
    )
  }
  const table = parseCsvTable(buffer.toString('utf8'))
  const headerIndex = table.records.findIndex((record) => !isBlankRecord(record))
  const header = table.records[headerIndex]
  if (!header) throw new Error('The tracker CSV is empty.')

  const columns = new Map<string, number>()
  header.cells.forEach((cell, index) => {
    const key = cell.trim().toLowerCase()
    if (key && !columns.has(key)) columns.set(key, index)
  })
  if (!columns.has('name of series')) {
    throw new Error(
      'The tracker CSV has no "Name of Series" column. Choose the CSV exported by the Android app.'
    )
  }
  const stableIdColumn = columns.get('stable id')

  const rows: TrackerRow[] = []
  for (let index = headerIndex + 1; index < table.records.length; index += 1) {
    const record = table.records[index]
    if (isBlankRecord(record)) continue
    rows.push({
      record,
      rowNumber: index + 1,
      stableId:
        stableIdColumn === undefined ? '' : (record.cells[stableIdColumn] ?? '').trim(),
      wellFormed: !record.unterminated && record.cells.length === header.cells.length,
      duplicateId: false
    })
  }

  const idCounts = new Map<string, number>()
  for (const row of rows) {
    if (row.stableId) idCounts.set(row.stableId, (idCounts.get(row.stableId) ?? 0) + 1)
  }
  for (const row of rows) row.duplicateId = (idCounts.get(row.stableId) ?? 0) > 1

  const issues: TrackerCsvIssue[] = []
  const nameColumn = columns.get('name of series') as number
  for (const row of rows) {
    const where = { rowNumber: row.rowNumber, line: row.record.line }
    if (row.record.unterminated) {
      issues.push({
        ...where,
        kind: 'unterminated-quote',
        message: 'A quoted value is never closed, so this row and the rest of the file cannot be read reliably.'
      })
      continue
    }
    if (!row.wellFormed) {
      issues.push({
        ...where,
        kind: 'wrong-column-count',
        message: `The row has ${row.record.cells.length} values but the header has ${header.cells.length}.`
      })
    }
    if (!(row.record.cells[nameColumn] ?? '').trim()) {
      issues.push({ ...where, kind: 'missing-name', message: 'The row has no "Name of Series" value.' })
    }
    if (row.duplicateId) {
      issues.push({
        ...where,
        kind: 'duplicate-stable-id',
        message: `The Stable ID is shared with ${(idCounts.get(row.stableId) ?? 1) - 1} other row(s).`
      })
    }
  }

  return {
    path,
    fingerprint: fingerprintOf(buffer, modifiedMs),
    table,
    header,
    columns,
    rows,
    issues
  }
}

export async function readTrackerCsvSnapshot(path: string): Promise<TrackerCsvSnapshot> {
  const info = await stat(path)
  if (info.size > MAX_TRACKER_CSV_BYTES) {
    throw new Error('The tracker CSV is larger than 50 MB, which is not expected for a tracker file.')
  }
  const buffer = await readFile(path)
  return parseTrackerCsv(path, buffer, info.mtimeMs)
}
