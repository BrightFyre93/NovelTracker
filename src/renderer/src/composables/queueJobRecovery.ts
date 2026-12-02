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
