import type { Ref } from 'vue'
import type {
  DiscoveryQueueItemSummary,
  QueueEpubOverrides
} from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import type { State } from './queueStatus'
import type { QueueBusyState, QueueFeedback } from './useQueueBusyState'

export interface QueueBatchActionDeps {
  feedback: QueueFeedback
  busy: QueueBusyState
  refreshQueue: () => Promise<void>
  outputDirectory: State<string>
  queueItemCount: State<number>
  completedQueueCount: State<number>
  hasActiveItems: State<boolean>
  batchQueueableItems: State<DiscoveryQueueItemSummary[]>
  batchAcceptableItems: State<DiscoveryQueueItemSummary[]>
  selectedQueueableItems: State<DiscoveryQueueItemSummary[]>
  selectedQueueItemIds: Ref<string[]>
}

/** Actions that touch many queue jobs at once: queue/accept in bulk, retry all, clear. */
export function useQueueBatchActions(deps: QueueBatchActionDeps) {
  const { error, notice } = deps.feedback
  const {
    retryingAllDiscoveries,
    downloadActionId,
    batchQueueing,
    batchAccepting,
    clearing,
    clearingCompleted
  } = deps.busy

  /** Accepts the suggestions when needed, then queues the EPUB. Returns a failure message or null. */
  async function queueRecommendedEpub(item: DiscoveryQueueItemSummary): Promise<string | null> {
    if (item.status === 'needs-review') {
      const accepted = await window.novelTracker.acceptQueueRecommendations(item.id)
      if (!accepted.ok) return `${item.title}: ${accepted.error}`
    }

    const overrides: QueueEpubOverrides = {
      title: item.title,
      author: item.author,
      description: item.description,
      coverUrl: item.coverUrl,
      alternativeNames: [...item.alternativeNames],
      genres: [...item.genres],
      source: item.source,
      novelStatus: item.novelStatus,
      language: 'en',
      outputDirectory: deps.outputDirectory.value
    }
    const result = await window.novelTracker.enqueueEpubFromSnapshot(item.id, overrides)
    return result.ok ? null : `${item.title}: ${result.error}`
  }

  async function queueOneRecommendedEpub(item: DiscoveryQueueItemSummary): Promise<void> {
    error.value = ''
    notice.value = ''
    downloadActionId.value = item.id
    try {
      const failure = await queueRecommendedEpub(item)
      if (failure) {
        error.value = failure
        return
      }
      notice.value = `Queued EPUB for ${item.title}.`
      await deps.refreshQueue()
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      downloadActionId.value = ''
    }
  }

  /** Queues each item in turn and reports how many succeeded and which failed. */
  async function queueEach(
    jobs: DiscoveryQueueItemSummary[]
  ): Promise<{ queued: number; failures: string[] }> {
    const failures: string[] = []
    let queued = 0
    for (const item of jobs) {
      try {
        const failure = await queueRecommendedEpub(item)
        if (failure) failures.push(failure)
        else queued += 1
      } catch (reason) {
        failures.push(`${item.title}: ${toMessage(reason)}`)
      }
    }
    return { queued, failures }
  }

  async function queueAllRecommendedEpubs(): Promise<void> {
    error.value = ''
    notice.value = ''
    batchQueueing.value = true
    try {
      const { queued, failures } = await queueEach(deps.batchQueueableItems.value)
      notice.value = `Queued ${queued} safe EPUB job${queued === 1 ? '' : 's'}.`
      if (failures.length) error.value = failures.join(' ')
      await deps.refreshQueue()
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      batchQueueing.value = false
    }
  }

  async function queueSelectedEpubs(): Promise<void> {
    const selectedItems = [...deps.selectedQueueableItems.value]
    if (selectedItems.length === 0) return
    error.value = ''
    notice.value = ''
    batchQueueing.value = true
    try {
      const { queued, failures } = await queueEach(selectedItems)
      deps.selectedQueueItemIds.value = []
      notice.value = `Queued ${queued} selected EPUB job${queued === 1 ? '' : 's'}.`
      if (failures.length) error.value = failures.join(' ')
      await deps.refreshQueue()
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      batchQueueing.value = false
    }
  }

  async function acceptSafeSuggestions(): Promise<void> {
    error.value = ''
    notice.value = ''
    batchAccepting.value = true
    let applied = 0
    try {
      for (const item of deps.batchAcceptableItems.value) {
        const result = await window.novelTracker.acceptQueueRecommendations(item.id)
        if (!result.ok) {
          error.value = `${applied} item(s) accepted before "${item.title}" failed: ${result.error}`
          return
        }
        applied += 1
      }
      notice.value = applied
        ? `Applied suggestions to ${applied} item${applied === 1 ? '' : 's'}. Review chapters and manual selections before queueing EPUBs.`
        : 'No items currently meet the confidence requirement for batch acceptance.'
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      batchAccepting.value = false
    }
  }

  async function retryAllFailedScans(): Promise<void> {
    error.value = ''
    notice.value = ''
    retryingAllDiscoveries.value = true
    try {
      const result = await window.novelTracker.retryAllFailedDiscoveries()
      if (!result.ok) {
        error.value = result.error
        return
      }
      notice.value = result.value
        ? `Queued ${result.value.toLocaleString()} failed scan${result.value === 1 ? '' : 's'} for retry.`
        : 'There are no failed scans to retry.'
      await deps.refreshQueue()
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      retryingAllDiscoveries.value = false
    }
  }

  async function clearQueue(): Promise<void> {
    if (deps.hasActiveItems.value) {
      error.value = 'Finish, cancel, or remove active EPUB jobs before clearing the queue.'
      return
    }
    if (
      !window.confirm(
        `Remove all ${deps.queueItemCount.value} saved queue items? Job history will remain. This cannot be undone.`
      )
    )
      return
    error.value = ''
    notice.value = ''
    clearing.value = true
    try {
      const result = await window.novelTracker.clearDiscoveryQueue()
      if (!result.ok) {
        error.value = result.error
        return
      }
      notice.value = 'Cleared the discovery queue.'
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      clearing.value = false
    }
  }

  async function clearCompletedQueueItems(): Promise<void> {
    const completedCount = deps.completedQueueCount.value
    if (completedCount === 0) return
    if (
      !window.confirm(
        `Remove ${completedCount} completed queue entries? EPUB files and job history will remain.`
      )
    )
      return
    error.value = ''
    notice.value = ''
    clearingCompleted.value = true
    try {
      const result = await window.novelTracker.clearCompletedDiscoveryQueueItems()
      if (!result.ok) {
        error.value = result.error
        return
      }
      notice.value = `Removed ${completedCount} completed queue entries. EPUB files and job history were kept.`
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      clearingCompleted.value = false
    }
  }

  return {
    queueOneRecommendedEpub,
    queueAllRecommendedEpubs,
    queueSelectedEpubs,
    acceptSafeSuggestions,
    retryAllFailedScans,
    clearQueue,
    clearCompletedQueueItems
  }
}
