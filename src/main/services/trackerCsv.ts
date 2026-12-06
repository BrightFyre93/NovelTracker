import { createHash } from 'node:crypto'
import type { TrackerCsvLoad, TrackerNovel, TrackerSource } from '../../shared/contracts'
import { readTrackerCsvSnapshot, trackerCell } from './tracker/trackerTable'

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password
  } catch {
    return false
  }
}

/**
 * The Android CSV has no URL columns: it stores the site page name in `Slug` and
 * the sources a novel exists on in `Found On` (`com`, `net`, ...). A source's
 * novel page is built from its key and the slug, using the same page shapes as
 * the Android app and the discovery parsers.
 */
interface SlugSource {
  label: string
  build: (slug: string) => string
}

const SLUG_SOURCES = new Map<string, SlugSource>([
  ['com', { label: 'novelfull.com', build: (slug) => `https://novelfull.com/${slug}.html` }],
  ['net', { label: 'novelfull.net', build: (slug) => `https://novelfull.net/${slug}.html` }],
  ['novelbin', { label: 'novelbin.cc', build: (slug) => `https://novelbin.cc/book/${slug}/` }],
  [
    'freewebnovel',
    { label: 'freewebnovel.com', build: (slug) => `https://freewebnovel.com/novel/${slug}` }
  ]
])

/** The source keys listed in `Found On` / `Preferred Source`, preferred first, known keys only. */
function sourceKeys(row: Record<string, string>): string[] {
  const listed = (row['Found On'] ?? '')
    .split(/[,;]/)
    .map((key) => key.trim().toLowerCase())
    .filter((key) => SLUG_SOURCES.has(key))
  const keys = listed.length > 0 ? [...new Set(listed)] : ['com', 'net']
  const preferred = (row['Preferred Source'] ?? '').trim().toLowerCase()
  return keys.includes(preferred) ? [preferred, ...keys.filter((key) => key !== preferred)] : keys
}

function slugSources(row: Record<string, string>): TrackerSource[] {
  const slug = (row.Slug ?? '').trim()
  if (!slug) return []
  // The slug column may hold a full link instead of a page name.
  if (isHttpUrl(slug)) return [{ label: 'Slug link', url: slug, valid: true }]
  const pageName = encodeURIComponent(slug)
  return sourceKeys(row).flatMap((key) => {
    const source = SLUG_SOURCES.get(key)
    if (!source) return []
    const url = source.build(pageName)
    return [{ label: source.label, url, valid: isHttpUrl(url) }]
  })
}

/** The columns the picker reads, looked up by header name without regard to case. */
const PICKER_COLUMNS = [
  'Name of Series',
  'Stable ID',
  'Site Title',
  'Author',
  'Alternative Names',
  'Slug',
  'Found On',
  'Preferred Source',
  'URL (com)',
  'URL (net)'
] as const

/**
 * Reads the tracker CSV for the picker. A row that cannot be used is skipped
 * (or flagged) and reported in `issues` with its row number; it never stops the
 * rest of the file from loading.
 */
export async function readTrackerCsv(path: string): Promise<TrackerCsvLoad> {
  const snapshot = await readTrackerCsvSnapshot(path)
  const skipped = new Set(
    snapshot.issues
      .filter((issue) => issue.kind === 'missing-name' || issue.kind === 'unterminated-quote')
      .map((issue) => issue.rowNumber)
  )

  const novels: TrackerNovel[] = []
  for (const trackerRow of snapshot.rows) {
    if (skipped.has(trackerRow.rowNumber)) continue
    const row: Record<string, string> = {}
    for (const name of PICKER_COLUMNS) row[name] = trackerCell(snapshot, trackerRow, name)
    const title = row['Name of Series']

    const explicitEntries: Array<[string, string]> = [
      ['URL (com)', row['URL (com)']],
      ['URL (net)', row['URL (net)']]
    ]
    const explicitSources: TrackerSource[] = explicitEntries
      .filter(([, url]) => url.length > 0)
      .map(([label, url]) => ({ label, url, valid: isHttpUrl(url) }))
    // Slug-built sources fill in what the URL columns do not already cover.
    const knownUrls = new Set(explicitSources.map((source) => source.url))
    const sources: TrackerSource[] = [
      ...explicitSources,
      ...slugSources(row).filter((source) => !knownUrls.has(source.url))
    ]

    // A Stable ID shared by several rows cannot say which row is meant, so those rows get
    // an identity of their own; they are flagged in `issues` and never written back to.
    const identity = trackerRow.duplicateId
      ? createHash('sha256').update(`duplicate\n${trackerRow.stableId}\n${trackerRow.rowNumber}`).digest('hex')
      : row['Stable ID'] ||
        createHash('sha256').update(`${title}\n${row.Slug}\n${row.Author}`).digest('hex')

    novels.push({
      stableId: identity,
      rowNumber: trackerRow.rowNumber,
      title,
      siteTitle: row['Site Title'],
      author: row.Author,
      alternativeNames: row['Alternative Names'],
      sources
    })
  }

  return { novels, issues: snapshot.issues, rowCount: snapshot.rows.length }
}
