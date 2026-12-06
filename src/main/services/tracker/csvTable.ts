/**
 * A CSV reader and writer that can put a file back byte for byte.
 *
 * Every record keeps the exact text of each cell, its quoting and its line
 * ending. A record that is not edited is written back unchanged, and an edited
 * record changes only the cells that were edited. This is what lets Windows
 * update a few cells of the Android app's CSV without reformatting the rest.
 */

export interface CsvRecord {
  /** The 1-based physical line the record starts on (a quoted cell can span lines). */
  line: number
  /** The text of each cell exactly as in the file, quotes included. */
  rawCells: string[]
  /** The decoded value of each cell. */
  cells: string[]
  /** The line ending after the record; empty for a last record without one. */
  eol: string
  /** True when a quoted cell was never closed, so the record runs to the end of the file. */
  unterminated: boolean
}

export interface CsvTable {
  /** True when the file starts with a UTF-8 byte order mark. */
  bom: boolean
  records: CsvRecord[]
}

const BOM = '\uFEFF'

export function isBlankRecord(record: CsvRecord): boolean {
  return record.cells.length === 1 && record.rawCells[0] === ''
}

export function parseCsvTable(text: string): CsvTable {
  const bom = text.startsWith(BOM)
  let pos = bom ? 1 : 0
  let line = 1
  const records: CsvRecord[] = []

  while (pos < text.length) {
    const startLine = line
    const rawCells: string[] = []
    const cells: string[] = []
    let unterminated = false
    let eol = ''

    for (;;) {
      const cellStart = pos
      let value = ''
      if (text[pos] === '"') {
        pos += 1
        let closed = false
        while (pos < text.length) {
          const char = text[pos]
          if (char === '"') {
            if (text[pos + 1] === '"') {
              value += '"'
              pos += 2
              continue
            }
            pos += 1
            closed = true
            break
          }
          // Count each line break once, so "\r\n" is one line.
          if (char === '\n' || (char === '\r' && text[pos + 1] !== '\n')) line += 1
          value += char
          pos += 1
        }
        if (closed) {
          // Text after the closing quote belongs to the same cell.
          while (pos < text.length && text[pos] !== ',' && text[pos] !== '\r' && text[pos] !== '\n') {
            value += text[pos]
            pos += 1
          }
        } else {
          unterminated = true
        }
      } else {
        while (pos < text.length && text[pos] !== ',' && text[pos] !== '\r' && text[pos] !== '\n') pos += 1
        value = text.slice(cellStart, pos)
      }
      rawCells.push(text.slice(cellStart, pos))
      cells.push(value)

      if (pos >= text.length) break
      if (text[pos] === ',') {
        pos += 1
        if (pos >= text.length) {
          // A trailing comma at the end of the file leaves one more, empty cell.
          rawCells.push('')
          cells.push('')
          break
        }
        continue
      }
      if (text[pos] === '\r' && text[pos + 1] === '\n') {
        eol = '\r\n'
        pos += 2
      } else {
        eol = text[pos]
        pos += 1
      }
      line += 1
      break
    }

    records.push({ line: startLine, rawCells, cells, eol, unterminated })
  }

  return { bom, records }
}

export function serializeCsvTable(table: CsvTable): string {
  const body = table.records.map((record) => record.rawCells.join(',') + record.eol).join('')
  return (table.bom ? BOM : '') + body
}

/** Encodes a value as a CSV cell, quoting it only when it has to be (or when `forceQuote` is set). */
export function encodeCsvCell(value: string, forceQuote = false): string {
  const needsQuotes = forceQuote || /[",\r\n]/.test(value) || value !== value.trim()
  return needsQuotes ? `"${value.replace(/"/g, '""')}"` : value
}

/**
 * Replaces one cell, keeping the cell's existing quoting style. The record must
 * already have that cell: a short row is never padded.
 */
export function setCsvCell(record: CsvRecord, index: number, value: string): void {
  const wasQuoted = record.rawCells[index]?.startsWith('"') ?? false
  record.rawCells[index] = encodeCsvCell(value, wasQuoted)
  record.cells[index] = value
}
