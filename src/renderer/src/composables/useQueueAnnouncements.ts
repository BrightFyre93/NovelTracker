import { ref, watch, type Ref } from 'vue'
import type { DiscoveryQueueItemSummary, DiscoveryQueueStatus } from '../../../shared/contracts'

/** Status changes worth telling a screen-reader user about, with the words to use. */
const ANNOUNCED_STATUSES: Partial<Record<DiscoveryQueueStatus, string>> = {
  'needs-review': 'ready for review',
  completed: 'completed',
  'partially-completed': 'partially completed',
  'packaging-failed': 'packaging failed',
  failed: 'failed'
}

const MAX_NAMED = 3

/**
 * Builds a short message when jobs finish or fail, for a polite live region.
 * Only changes after the first snapshot are announced, so opening the page
 * does not read out every job already in the queue. The message is replaced
 * (not queued) so a busy queue cannot flood the reader.
 */
export function useQueueAnnouncements(items: Ref<DiscoveryQueueItemSummary[]>) {
  const announcement = ref('')
  const previousStatuses = new Map<string, DiscoveryQueueStatus>()

  watch(items, (current) => {
    const messages: string[] = []
    const currentIds = new Set<string>()
    for (const item of current) {
      currentIds.add(item.id)
      const before = previousStatuses.get(item.id)
      const words = ANNOUNCED_STATUSES[item.status]
      if (before !== undefined && before !== item.status && words) {
        messages.push(`${item.title} ${words}`)
      }
      previousStatuses.set(item.id, item.status)
    }
    for (const id of previousStatuses.keys()) {
      if (!currentIds.has(id)) previousStatuses.delete(id)
    }
    if (messages.length === 0) return
    const named = messages.slice(0, MAX_NAMED).join('. ')
    const rest = messages.length - MAX_NAMED
    announcement.value = rest > 0 ? `${named}. And ${rest} more.` : named
  })

  return { announcement }
}
