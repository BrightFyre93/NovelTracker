import type { ChapterLink, EpubOutputOptions, GenerateEpubInput } from './epub'
import type { SiteExtractionMode } from './settings'

export type DownloadJobStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'completed'
  | 'partially-completed'
  | 'failed'
  | 'cancelled'
  | 'interrupted'

export interface DownloadHistoryEntry {
  id: string
  queueItemId?: string
  title: string
  author: string
  sourceUrl: string
  trackerRow: GenerateEpubInput['trackerRow'] | null
  selectedChapterCount: number
  status: DownloadJobStatus
  completedChapters: number
  outputPath: string
  outputPaths?: EpubOutputRecord[]
  error: string
  startedAt: string
  updatedAt: string
}

export interface EpubOutputRecord {
  volumeIndex: number
  filename: string
  path: string
  byteSize: number
  sha256: string
  status: 'published'
  /** Hash of the chapters and options this volume was built from. */
  fingerprint?: string
}

export interface TrackerSource {
  label: string
  url: string
  valid: boolean
}

export interface TrackerNovel {
  stableId: string
  rowNumber: number
  title: string
  siteTitle: string
  author: string
  alternativeNames: string
  sources: TrackerSource[]
}

export type TrackerCsvIssueKind =
  | 'missing-name'
  | 'wrong-column-count'
  | 'duplicate-stable-id'
  | 'unterminated-quote'

/** A row of the tracker CSV that could not be used as-is, so it was skipped or flagged. */
export interface TrackerCsvIssue {
  kind: TrackerCsvIssueKind
  /** The row number a spreadsheet shows: the header is row 1. */
  rowNumber: number
  /** The 1-based line of the file where the row starts. */
  line: number
  message: string
}

export interface TrackerCsvLoad {
  /** The rows the picker can offer. */
  novels: TrackerNovel[]
  /** Rows that were skipped or flagged, with the reason. */
  issues: TrackerCsvIssue[]
  /** How many data rows the file has (blank lines are not counted). */
  rowCount: number
}

/** Identifies one version of the tracker CSV, so a later write can tell it changed from outside. */
export interface TrackerCsvFingerprint {
  size: number
  modifiedMs: number
  sha256: string
}

/** A change of one row's Downloaded Through Chapter that the library's evidence supports. */
export interface TrackerSyncProposal {
  stableId: string
  rowNumber: number
  /** The novel's name in the CSV. */
  name: string
  /** The novel's name in the library. */
  libraryTitle: string
  /** How the library novel was matched to the row. A name match needs the user's confirmation. */
  basis: 'slug' | 'name'
  current: number
  proposed: number
  /** The row's current Downloaded Set By value. */
  setBy: string
  /** The highest chapter the library can prove, even beyond a gap. */
  highestVerified: number
  /** The first missing stretches between the proposed value and the highest verified chapter. */
  gaps: Array<{ from: number; to: number }>
  gapCount: number
}

export type TrackerSyncSkipReason =
  | 'no-stable-id'
  | 'duplicate-stable-id'
  | 'malformed-row'
  | 'ambiguous-match'
  | 'csv-ahead'
  | 'gap-after-current'
  | 'no-verified-chapters'

export interface TrackerSyncSkip {
  reason: TrackerSyncSkipReason
  /** The novel, as named in the library or the CSV. */
  name: string
  rowNumber: number | null
  message: string
}

export interface TrackerSyncPreview {
  csvPath: string
  fingerprint: TrackerCsvFingerprint
  proposals: TrackerSyncProposal[]
  /** The first skipped novels with their reasons. */
  skipped: TrackerSyncSkip[]
  skippedCount: number
  /** Matched novels whose row already says what the library proves. */
  upToDateCount: number
  /** Library novels with no row in the CSV. */
  unmatchedLibraryNovels: number
}

export interface TrackerSyncRequest {
  /** The version of the CSV the user reviewed. */
  fingerprint: TrackerCsvFingerprint
  changes: Array<{
    stableId: string
    /** The value the user saw as current; the change is skipped if the row no longer says that. */
    expectedCurrent: number
    newValue: number
  }>
}

export interface TrackerSyncApplyResult {
  applied: number
  /** Changes that were not written, with the reason. */
  skipped: Array<{ stableId: string; name: string; message: string }>
  /** The CSV was changed by something else after the review. Rows that still matched were updated. */
  csvChangedSinceReview: boolean
  /** Where the copy of the CSV from before the write was saved. */
  backupPath: string
}

export type DiscoveryQueueStatus =
  | 'discovering'
  | 'needs-review'
  | 'ready'
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'partially-completed'
  | 'packaging-failed'
  | 'failed'
  | 'cancelled'

export type ChapterArchiveStatus =
  'confirmed' | 'probable' | 'uncertain' | 'missing'

export interface QueueChapter extends ChapterLink {
  selected: boolean
  archiveStatus: ChapterArchiveStatus
  archiveSources: string[]
  chapterNumber: number | null
  archiveGap: boolean
  recommended: boolean
}

export interface QueueDownloadOptions {
  title: string
  author: string
  description: string
  coverUrl: string
  alternativeNames: string[]
  genres: string[]
  source: string
  novelStatus: string
  language: string
  filename: string
  sourceUrl: string
  outputDirectory: string
  epubCss: string
  omitHttp404Chapters?: boolean
  outputOptions: EpubOutputOptions
}

export interface QueuedEpubJob {
  queueItemId: string
  historyId: string
}

export interface QueueEpubOverrides {
  title?: string
  author?: string
  description?: string
  coverUrl?: string
  alternativeNames?: string[]
  genres?: string[]
  source?: string
  novelStatus?: string
  language?: string
  filename?: string
  outputDirectory: string
}

export interface FailedQueueChapter {
  url: string
  title: string
  error: string
  httpStatus?: number | null
  omitted?: boolean
}

export interface QueueChapterSummary {
  total: number
  selected: number
  recommended: number
  hasUncertainArchiveChapters: boolean
  latestTitle: string
}

export interface DiscoveryQueueItem {
  id: string
  sequence: number
  title: string
  author: string
  description: string
  coverUrl: string
  alternativeNames: string[]
  genres: string[]
  source: string
  novelStatus: string
  detectedLanguage?: string
  sourceUrl: string
  origin: 'tracker' | 'manual'
  separateJob?: boolean
  trackerRow: GenerateEpubInput['trackerRow'] | null
  status: DiscoveryQueueStatus
  parserName: string
  siteExtractionMode?: SiteExtractionMode
  chapters: QueueChapter[]
  chapterSummary: QueueChapterSummary
  /** True when the user reversed the discovered chapter order (kept on refresh). */
  chapterOrderReversed?: boolean
  /** Chapter URLs edited by the user: original discovered URL to edited URL. */
  chapterUrlEdits?: Record<string, string>
  targetOutputPath: string
  discoveryChanges: string
  recommendationSummary: string
  repackageOnly: boolean
  saveAvailableChaptersOnly?: boolean
  downloadOptions: QueueDownloadOptions | null
  downloadStartedAt: string
  /** Time spent actually downloading, in milliseconds. It grows only while the job is `downloading`. */
  downloadElapsedMs: number
  /** While `downloading`: when `downloadElapsedMs` was last brought up to date. Otherwise null. */
  downloadTickAt: string | null
  queuedAt: string
  failedChapters: FailedQueueChapter[]
  outputPath: string
  outputPaths?: EpubOutputRecord[]
  downloadHistoryId: string
  progress: JobProgress | null
  error: string
  recoveryReason?: 'missing-history'
  discoveredAt: string
  updatedAt: string
}

export type DiscoveryQueueItemSummary = Omit<
  DiscoveryQueueItem,
  'chapters'
> & {
  failedChapterCount: number
  /** How many of the failed-chapter entries were omitted under the job's 404 policy. */
  omittedChapterCount: number
}

export interface DiscoveryQueueSnapshot {
  revision: number
  items: DiscoveryQueueItemSummary[]
}

export interface DiscoveryQueueUpdate {
  revision: number
  upserted: DiscoveryQueueItemSummary[]
  removedIds: string[]
  order: string[]
}

export interface ChapterSelectionRange {
  start: number
  end: number
}

export type ChapterSelectionUpdate =
  | { mode: 'ids'; ids: string[] }
  | { mode: 'ranges'; ranges: ChapterSelectionRange[] }

export interface DiscoveryQueueInput {
  title: string
  author: string
  sourceUrl: string
  origin: DiscoveryQueueItem['origin']
  separateJob?: boolean
  trackerRow?: GenerateEpubInput['trackerRow']
}

export interface JobProgress {
  current: number
  total: number
  message: string
}
