import type {
  DiscoveryQueueItemSummary,
  DiscoveryQueueStatus
} from '../../../shared/contracts'

/** Anything with a `.value`, so plain refs, computed refs and context entries all fit. */
export type State<T> = Readonly<{ value: T }>

export interface QueueStatusOption {
  value: DiscoveryQueueStatus
  label: string
}

export interface QueueStatusGroup {
  status: DiscoveryQueueStatus
  label: string
  items: DiscoveryQueueItemSummary[]
}

export const queueStatusOptions: readonly QueueStatusOption[] = [
  { value: 'discovering', label: 'Discovering' },
  { value: 'needs-review', label: 'Needs review' },
  { value: 'ready', label: 'Ready' },
  { value: 'queued', label: 'Queued' },
  { value: 'downloading', label: 'Downloading' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed / downloaded' },
  { value: 'partially-completed', label: 'Partially completed' },
  { value: 'packaging-failed', label: 'Packaging failed — retry packaging' },
  { value: 'failed', label: 'Failed' },
  { value: 'cancelled', label: 'Cancelled' }
]

export const QUEUE_ITEMS_PER_PAGE = 30

/** Statuses that block "Clear queue" because work is still running or waiting. */
export const ACTIVE_QUEUE_STATUSES: readonly DiscoveryQueueStatus[] = [
  'discovering',
  'queued',
  'downloading',
  'paused'
]

export function isQueueStatus(value: unknown): value is DiscoveryQueueStatus {
  return queueStatusOptions.some((option) => option.value === value)
}

export function compareQueuedItems(
  left: DiscoveryQueueItemSummary,
  right: DiscoveryQueueItemSummary
): number {
  return left.sequence - right.sequence || left.id.localeCompare(right.id)
}

export function compareQueueItemsByTitle(
  left: DiscoveryQueueItemSummary,
  right: DiscoveryQueueItemSummary
): number {
  return left.title.localeCompare(right.title, 'en', { numeric: true, sensitivity: 'base' }) ||
    left.title.localeCompare(right.title) ||
    left.id.localeCompare(right.id)
}

export function hasQueueableChapters(item: DiscoveryQueueItemSummary): boolean {
  if (item.status === 'ready') return item.chapterSummary.selected > 0
  return item.chapterSummary.recommended > 0
}
