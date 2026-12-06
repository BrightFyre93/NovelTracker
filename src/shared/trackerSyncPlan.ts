import type {
  LibraryFileRecord,
  TrackerSyncProposal,
  TrackerSyncSkip
} from './contracts'
import { mergeKey, mostCommon, slugFromSourceUrl } from './downloadSyncText'
import { normalizeNovelTitleForGrouping } from './novelTitle'

/** One tracker CSV row, reduced to what the planner needs. */
export interface SyncRow {
  stableId: string
  rowNumber: number
  name: string
  slug: string
  /** Downloaded Through Chapter as written; null when it is not a whole number. */
  current: number | null
  setBy: string
  /** The row has as many cells as the header. Rows that do not are never changed. */
  wellFormed: boolean
  /** Another row has the same Stable ID. */
  duplicateId: boolean
}

export interface SyncPlan {
  proposals: TrackerSyncProposal[]
  skipped: TrackerSyncSkip[]
  /** Matched novels whose row already says what the library proves. */
  upToDateCount: number
  /** Library novels with no row in the CSV. */
  unmatchedLibraryNovels: number
}

const MAX_GAP_RANGES = 5

/**
 * The chapters (rounded down: 101.1 counts as 101) one file proves are downloaded.
 * Only chapter lists read from the file or corrected by the user count, and a
 * table of contents counts only inside the range the file name claims. A file
 * known only by its name proves nothing, so it contributes no chapters.
 */
export function verifiedChapters(file: LibraryFileRecord): number[] {
  if (file.coverageConfidence !== 'extracted-toc' && file.coverageConfidence !== 'user-corrected') {
    return []
  }
  let chapters = file.chapterNumbers.filter((chapter) => Number.isFinite(chapter) && chapter >= 0)
  const range = file.filenameRange
  if (file.coverageConfidence === 'extracted-toc' && range) {
    chapters = chapters.filter((chapter) => chapter >= range.start && chapter <= range.end)
  }
  return chapters.map((chapter) => Math.floor(chapter))
}

/** The highest chapter reachable from `from` without skipping one. */
export function contiguousThrough(covered: ReadonlySet<number>, from: number): number {
  let through = from
  while (covered.has(through + 1)) through += 1
  return through
}

/** The stretches of missing chapters after `from`, up to `to` (which is covered). */
function missingRanges(
  covered: ReadonlySet<number>,
  from: number,
  to: number
): { ranges: Array<{ from: number; to: number }>; count: number } {
  const ranges: Array<{ from: number; to: number }> = []
  let count = 0
  let start: number | null = null
  for (let chapter = from + 1; chapter <= to; chapter += 1) {
    if (!covered.has(chapter)) {
      if (start === null) start = chapter
    } else if (start !== null) {
      count += 1
      if (ranges.length < MAX_GAP_RANGES) ranges.push({ from: start, to: chapter - 1 })
      start = null
    }
  }
  return { ranges, count }
}

function rowSlugKey(slug: string): string {
  const trimmed = slug.trim()
  if (/^https?:\/\//i.test(trimmed)) return slugFromSourceUrl(trimmed)
  return trimmed.replace(/\.html?$/i, '').toLowerCase()
}

interface LibraryNovel {
  title: string
  titles: string[]
  slugs: string[]
  covered: Set<number>
  highest: number
}

function groupLibraryNovels(files: LibraryFileRecord[]): LibraryNovel[] {
  const groups = new Map<string, LibraryFileRecord[]>()
  for (const file of files) {
    const key = normalizeNovelTitleForGrouping(file.novelTitle)
    if (!key) continue
    const group = groups.get(key) ?? []
    group.push(file)
    groups.set(key, group)
  }
  return [...groups.values()].map((group) => {
    const titles = group.map((file) => file.novelTitle.trim()).filter(Boolean)
    const covered = new Set<number>()
    for (const file of group) for (const chapter of verifiedChapters(file)) covered.add(chapter)
    let highest = 0
    for (const chapter of covered) highest = Math.max(highest, chapter)
    return {
      title: mostCommon(titles),
      titles: [...new Set(titles)],
      slugs: [...new Set(group.map((file) => slugFromSourceUrl(file.sourceUrl)).filter(Boolean))],
      covered,
      highest
    }
  })
}

function indexRows(rows: SyncRow[], keyOf: (row: SyncRow) => string): Map<string, SyncRow[]> {
  const index = new Map<string, SyncRow[]>()
  for (const row of rows) {
    const key = keyOf(row)
    if (!key) continue
    const list = index.get(key) ?? []
    list.push(row)
    index.set(key, list)
  }
  return index
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)]
}

/**
 * Works out which tracker rows the library can move forward.
 *
 * - A library novel is matched to a row by its site page name (slug) first, then
 *   by its name. A name match needs the user's confirmation.
 * - Only increases are proposed, and only through chapters the library proves with
 *   no gap after the row's current value. A gap or a file known only by its name
 *   stops the advance there, and the gap is reported.
 * - A row without a unique Stable ID, or that is malformed, is never changed.
 */
export function planDownloadedSync(rows: SyncRow[], files: LibraryFileRecord[]): SyncPlan {
  const bySlug = indexRows(rows, (row) => rowSlugKey(row.slug))
  const byName = indexRows(rows, (row) => mergeKey(row.name))

  const proposals: TrackerSyncProposal[] = []
  const skipped: TrackerSyncSkip[] = []
  let upToDateCount = 0
  let unmatchedLibraryNovels = 0

  const claims = new Map<SyncRow, Array<{ novel: LibraryNovel; basis: 'slug' | 'name' }>>()
  for (const novel of groupLibraryNovels(files)) {
    let basis: 'slug' | 'name' = 'slug'
    let candidates = unique(novel.slugs.flatMap((slug) => bySlug.get(slug) ?? []))
    if (candidates.length === 0) {
      basis = 'name'
      candidates = unique(novel.titles.flatMap((title) => byName.get(mergeKey(title)) ?? []))
    }
    if (candidates.length === 0) {
      unmatchedLibraryNovels += 1
      continue
    }
    if (candidates.length > 1) {
      skipped.push({
        reason: 'ambiguous-match',
        name: novel.title,
        rowNumber: null,
        message: `${candidates.length} rows in the CSV match this novel (rows ${candidates
          .map((row) => row.rowNumber)
          .join(', ')}), so none is changed.`
      })
      continue
    }
    const row = candidates[0]
    claims.set(row, [...(claims.get(row) ?? []), { novel, basis }])
  }

  for (const [row, claimants] of claims) {
    if (claimants.length > 1) {
      skipped.push({
        reason: 'ambiguous-match',
        name: row.name,
        rowNumber: row.rowNumber,
        message: `${claimants.length} library novels match this row (${claimants
          .map((claim) => claim.novel.title)
          .join('; ')}), so it is not changed.`
      })
      continue
    }
    const { novel, basis } = claimants[0]
    const where = { name: row.name || novel.title, rowNumber: row.rowNumber }

    if (row.duplicateId) {
      skipped.push({
        ...where,
        reason: 'duplicate-stable-id',
        message: 'Another row has the same Stable ID, so the right row cannot be told. Not changed.'
      })
      continue
    }
    if (!row.stableId) {
      skipped.push({
        ...where,
        reason: 'no-stable-id',
        message:
          'This row has no Stable ID. Windows never writes a Stable ID into a row, so it is not changed.'
      })
      continue
    }
    if (!row.wellFormed || row.current === null) {
      skipped.push({
        ...where,
        reason: 'malformed-row',
        message: row.wellFormed
          ? 'Downloaded Through Chapter is not a whole number. Not changed.'
          : 'The row does not have the same number of values as the header. Not changed.'
      })
      continue
    }
    if (novel.highest === 0) {
      skipped.push({
        ...where,
        reason: 'no-verified-chapters',
        message:
          'The library only knows this novel from file names, which do not prove the chapters are downloaded.'
      })
      continue
    }

    const current = row.current
    if (novel.highest <= current) {
      if (novel.highest === current) {
        upToDateCount += 1
      } else {
        skipped.push({
          ...where,
          reason: 'csv-ahead',
          message: `The CSV already says ${current}, ahead of the ${novel.highest} the library can prove. Not lowered.`
        })
      }
      continue
    }

    const proposed = contiguousThrough(novel.covered, current)
    if (proposed <= current) {
      skipped.push({
        ...where,
        reason: 'gap-after-current',
        message: `Chapter ${current + 1} is not in the library (it reaches ${novel.highest}), so the count cannot advance.`
      })
      continue
    }
    const gaps = missingRanges(novel.covered, proposed, novel.highest)
    proposals.push({
      stableId: row.stableId,
      rowNumber: row.rowNumber,
      name: row.name,
      libraryTitle: novel.title,
      basis,
      current,
      proposed,
      setBy: row.setBy,
      highestVerified: novel.highest,
      gaps: gaps.ranges,
      gapCount: gaps.count
    })
  }

  const byNameOrder = (left: { name: string }, right: { name: string }): number =>
    left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
  proposals.sort(byNameOrder)
  skipped.sort(byNameOrder)
  return { proposals, skipped, upToDateCount, unmatchedLibraryNovels }
}
