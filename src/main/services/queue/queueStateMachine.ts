import type {
  DiscoveryQueueItem,
  DiscoveryQueueStatus
} from '../../../shared/contracts'

const allowedTransitions: Record<
  DiscoveryQueueStatus,
  readonly DiscoveryQueueStatus[]
> = {
  discovering: ['needs-review', 'failed', 'cancelled'],
  'needs-review': ['ready', 'discovering', 'queued', 'failed'],
  ready: ['needs-review', 'discovering', 'queued', 'failed'],
  queued: ['downloading', 'paused', 'cancelled', 'failed', 'discovering'],
  downloading: [
    'queued',
    'paused',
    'completed',
    'partially-completed',
    'packaging-failed',
    'failed',
    'cancelled'
  ],
  paused: ['queued', 'cancelled', 'failed'],
  completed: [],
  'partially-completed': ['queued', 'failed'],
  'packaging-failed': ['queued'],
  failed: ['discovering', 'queued', 'cancelled'],
  cancelled: ['discovering', 'queued']
}

const activeQueueStatuses = new Set<DiscoveryQueueStatus>([
  'discovering',
  'queued',
  'downloading',
  'paused'
])

export function isActiveQueueStatus(status: DiscoveryQueueStatus): boolean {
  return activeQueueStatuses.has(status)
}

/**
 * Brings the job's download time up to date. It counts only while the job is
 * `downloading`; any other status adds nothing. Each call adds the time since
 * the previous one, so it can be called as often as the job is saved.
 */
export function accrueDownloadTime(item: DiscoveryQueueItem, now: Date = new Date()): void {
  if (item.status !== 'downloading' || !item.downloadTickAt) return
  const tick = Date.parse(item.downloadTickAt)
  if (!Number.isNaN(tick) && now.getTime() > tick) {
    item.downloadElapsedMs += now.getTime() - tick
  }
  item.downloadTickAt = now.toISOString()
}

export function transitionQueueItem(
  item: DiscoveryQueueItem,
  nextStatus: DiscoveryQueueStatus
): void {
  if (item.status === nextStatus) return
  if (!allowedTransitions[item.status].includes(nextStatus)) {
    throw new Error(
      `Invalid queue status transition for "${item.title}": ${item.status} → ${nextStatus}.`
    )
  }
  const now = new Date()
  // Leaving `downloading` closes the running stretch; entering it starts a new one.
  accrueDownloadTime(item, now)
  item.status = nextStatus
  item.downloadTickAt = nextStatus === 'downloading' ? now.toISOString() : null
}
