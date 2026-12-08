import type { DiscoveryQueueItemSummary } from '../../../shared/contracts'

/** The six chapter counts shown for an EPUB job, each meaning one distinct thing. */
export interface QueueChapterCounts {
  /** Every chapter found on the source. */
  discovered: number
  /** Chapters chosen for this EPUB. */
  selected: number
  /** Chapters fetched and validated. */
  downloaded: number
  /** Chapters that exhausted their retries. */
  failed: number
  /** Discovered chapters that were not selected. */
  skipped: number
  /** Chapters left out under the job's HTTP 404 policy. */
  omitted: number
}

export function queueChapterCounts(item: DiscoveryQueueItemSummary): QueueChapterCounts {
  const discovered = item.chapterSummary.total
  const selected = item.chapterSummary.selected
  const omitted = item.omittedChapterCount
  const failed = Math.max(0, item.failedChapterCount - omitted)
  const downloaded =
    item.status === 'completed'
      ? Math.max(0, selected - omitted)
      : Math.min(item.progress?.current ?? 0, selected)
  return {
    discovered,
    selected,
    downloaded,
    failed,
    skipped: Math.max(0, discovered - selected),
    omitted
  }
}

export type PackActionKind = 'repackage' | 'retry-packaging' | 'package-partial' | 'unavailable'

export interface PackAction {
  kind: PackActionKind
  label: string
  /** Why the action cannot be used yet. Set only for `unavailable`. */
  reason: string
}

/**
 * The one "Pack EPUB" action a job offers right now. It never implies the EPUB
 * can be built before the selected chapters are fetched and validated: while
 * chapters are still being fetched it is unavailable, with the reason shown.
 * Returns null when there is nothing to pack (no EPUB job, or already completed).
 */
export function packActionFor(item: DiscoveryQueueItemSummary): PackAction | null {
  if (!item.downloadOptions || item.status === 'completed') return null

  const counts = queueChapterCounts(item)
  switch (item.status) {
    case 'queued':
    case 'downloading':
    case 'discovering':
      return {
        kind: 'unavailable',
        label: 'Pack EPUB',
        reason: item.repackageOnly
          ? 'Packing from saved chapters is already in progress.'
          : 'Chapters are still being fetched and validated.'
      }
    case 'paused':
      return {
        kind: 'unavailable',
        label: 'Pack EPUB',
        reason: 'Resume the job to finish fetching chapters before packing.'
      }
    case 'packaging-failed':
      return { kind: 'retry-packaging', label: 'Retry packaging offline', reason: '' }
    case 'failed':
    case 'partially-completed':
    case 'cancelled': {
      if (counts.downloaded === 0) {
        return {
          kind: 'unavailable',
          label: 'Pack EPUB',
          reason: 'No chapters have been fetched and validated yet.'
        }
      }
      const everythingFetched =
        item.failedChapterCount === 0 && counts.downloaded >= counts.selected
      return everythingFetched
        ? { kind: 'repackage', label: 'Pack EPUB offline', reason: '' }
        : { kind: 'package-partial', label: 'Pack available chapters…', reason: '' }
    }
    default:
      return null
  }
}

/**
 * The time a job has spent downloading, in milliseconds: what was saved plus the
 * running stretch since it was last saved, and only while it is downloading.
 */
export function elapsedDownloadMs(item: DiscoveryQueueItemSummary, nowMs: number): number {
  const saved = item.downloadElapsedMs
  if (item.status !== 'downloading' || !item.downloadTickAt) return saved
  const tick = Date.parse(item.downloadTickAt)
  return Number.isNaN(tick) ? saved : saved + Math.max(0, nowMs - tick)
}

/** `7:05`, or `1:07:05` from an hour on. */
export function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad = (value: number): string => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`
}

/**
 * The job's own error text, without the two sentences the job writes from its
 * failed and omitted counts: the counts line already shows those numbers.
 */
const FAILED_COUNT_SENTENCE = /\d[\d,]* chapter\(s\) failed\. Retry failed chapters to continue\.\s*/g
const OMITTED_COUNT_SENTENCE =
  /\d[\d,]* selected chapter\(s\) omitted after HTTP 404 under the saved policy\.\s*/g

export function visibleJobError(item: DiscoveryQueueItemSummary): string {
  if (!item.error) return ''
  if (!item.downloadOptions) return item.error
  return item.error.replace(FAILED_COUNT_SENTENCE, '').replace(OMITTED_COUNT_SENTENCE, '').trim()
}

/**
 * The single counts line of an EPUB job, for example
 * `80 of 120 chapters downloaded · 2 failed · 420 skipped (540 discovered)`.
 * Failed, omitted and skipped only appear when they are not zero, and
 * discovered is only mentioned when some chapters were left out.
 */
export function jobSummaryLine(item: DiscoveryQueueItemSummary): string {
  const c = queueChapterCounts(item)
  const parts = [`${c.downloaded.toLocaleString()} of ${c.selected.toLocaleString()} chapters downloaded`]
  if (c.failed > 0) parts.push(`${c.failed.toLocaleString()} failed`)
  if (c.omitted > 0) parts.push(`${c.omitted.toLocaleString()} omitted`)
  if (c.skipped > 0) {
    parts.push(`${c.skipped.toLocaleString()} skipped (${c.discovered.toLocaleString()} discovered)`)
  }
  return parts.join(' · ')
}
