import type {
  DiscoveryQueueItemSummary,
  DiscoveryQueueStatus,
  DownloadedNovelLookupResult
} from '../../../shared/contracts'

export type ResultFilter = 'all' | 'found' | 'not-found'
export type ResultState = 'in-library' | 'in-queue' | 'not-found'

/** A saved lookup. It stays valid while the library index is unchanged. */
export interface SavedMatch extends DownloadedNovelLookupResult {
  key: string
  checkedAt: string
  libraryScannedAt: string
}

export interface JobMatch {
  job: DiscoveryQueueItemSummary
  matchType: 'url' | 'name'
}

export interface ResultRow {
  key: string
  entry: SavedMatch
  jobMatches: JobMatch[]
  state: ResultState
}

export interface StoredState {
  version: 2
  results: string[]
  cache: Record<string, SavedMatch>
  /** Text typed in the URL box but not checked yet. */
  draft?: string
  filter?: ResultFilter
  grouped?: boolean
}

export interface ResultGroup {
  state: ResultState
  label: string
  rows: ResultRow[]
}

export const storageKey = 'novel-tracker.downloaded-check.v2'
export const legacyStorageKey = 'novel-tracker.downloaded-check.batch.v1'
export const MAX_SAVED_MATCHES = 3000
export const LOOKUP_BATCH_SIZE = 500
export const SEND_BATCH_SIZE = 100
export const ROWS_PER_PAGE = 50

const jobStatusLabels: Partial<Record<DiscoveryQueueStatus, string>> = {
  discovering: 'Discovering',
  'needs-review': 'Needs review',
  ready: 'Ready',
  queued: 'Queued',
  downloading: 'Downloading',
  paused: 'Paused',
  completed: 'Completed',
  'partially-completed': 'Partially completed',
  'packaging-failed': 'Packaging failed',
  failed: 'Failed'
}

export const filterOptions: Array<{ value: ResultFilter; label: string }> = [
  { value: 'all', label: 'All results' },
  { value: 'found', label: 'Found (library or current jobs)' },
  { value: 'not-found', label: 'Not found' }
]

export const groupDefinitions: Array<{ state: ResultState; label: string }> = [
  { state: 'not-found', label: 'Not found' },
  { state: 'in-queue', label: 'In current jobs only' },
  { state: 'in-library', label: 'In library' }
]

export function isSavedMatch(value: unknown): value is SavedMatch {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    typeof item.key === 'string' &&
    typeof item.url === 'string' &&
    typeof item.extractedName === 'string' &&
    typeof item.checkedAt === 'string' &&
    typeof item.libraryScannedAt === 'string' &&
    Array.isArray(item.matches) &&
    (item.matchType === null || item.matchType === 'url' || item.matchType === 'name')
  )
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : pluralForm}`
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

export function displayName(row: ResultRow): string {
  return row.entry.extractedName || 'Unrecognized novel name'
}

export function statusLabel(row: ResultRow): string {
  if (row.state === 'in-library') return row.jobMatches.length > 0 ? 'In library and queue' : 'In library'
  return row.state === 'in-queue' ? 'In queue' : 'Not found'
}

export function statusClass(row: ResultRow): string {
  if (row.state === 'in-library') return 'status-completed'
  return row.state === 'in-queue' ? 'status-queued' : 'status-paused'
}

export function libraryExplanation(row: ResultRow): string {
  if (row.entry.matchType === 'url') return 'Matched by URL: your library has this exact source URL.'
  if (row.entry.matchType === 'name') {
    return 'Matched by name: your library has a novel with this name, but not this exact source URL.'
  }
  return 'Not in your library.'
}

export function jobExplanation(match: JobMatch): string {
  const status = jobStatusLabels[match.job.status] ?? match.job.status.replace(/-/g, ' ')
  const how = match.matchType === 'url' ? 'matched by URL' : 'matched by name'
  return `${match.job.title} · ${status} · ${how}`
}

export function pathSummary(paths: string[]): string {
  if (paths.length <= 2) return paths.join(' · ')
  return `${paths.slice(0, 2).join(' · ')} · and ${(paths.length - 2).toLocaleString()} more`
}

export function splitUrls(text: string): string[] {
  // Commas only separate URLs when another URL follows, because URLs may contain commas.
  return text
    .split(/[\r\n]+|,(?=\s*https?:\/\/)/i)
    .map((value) => value.trim())
    .filter(Boolean)
}
