import { ref } from 'vue'
import type {
  DiscoveryQueueItem,
  DiscoveryQueueItemSummary,
  FailedQueueChapter,
  SiteExtractionMode
} from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import type { QueueBusyState, QueueFeedback } from './useQueueBusyState'

export interface QueueItemActionDeps {
  feedback: QueueFeedback
  busy: QueueBusyState
  refreshQueue: () => Promise<void>
  clearParserModeDraft: (itemId: string) => void
  sourceUrlForItem: (item: DiscoveryQueueItemSummary) => string
  openItem: (item: DiscoveryQueueItem) => void
}

/** Actions on one queue job: discovery, download control, recovery, ordering, removal. */
export function useQueueItemActions(deps: QueueItemActionDeps) {
  const { error, notice } = deps.feedback
  const {
    retryingId,
    browserOpeningId,
    browserRetryingId,
    browserReadyId,
    cancelingDiscoveryId,
    refreshingId,
    removingId,
    downloadActionId
  } = deps.busy

  const expandedFailedChapterId = ref('')
  const failedChapterDetails = ref<FailedQueueChapter[]>([])
  const loadingFailedChapterId = ref('')

  async function copySourceUrl(item: DiscoveryQueueItemSummary): Promise<void> {
    error.value = ''
    notice.value = ''
    try {
      await navigator.clipboard.writeText(deps.sourceUrlForItem(item))
      notice.value = `Copied the source URL for ${item.title}.`
    } catch (reason) {
      error.value = `Could not copy the source URL: ${toMessage(reason)}`
    }
  }

  async function toggleFailedChapterDetails(item: DiscoveryQueueItemSummary): Promise<void> {
    if (expandedFailedChapterId.value === item.id) {
      expandedFailedChapterId.value = ''
      return
    }

    error.value = ''
    expandedFailedChapterId.value = item.id
    failedChapterDetails.value = []
    loadingFailedChapterId.value = item.id
    try {
      const result = await window.novelTracker.getFailedQueueChapters(item.id)
      if (expandedFailedChapterId.value !== item.id) return
      if (!result.ok) {
        error.value = result.error
        expandedFailedChapterId.value = ''
        return
      }
      failedChapterDetails.value = result.value
    } catch (reason) {
      if (expandedFailedChapterId.value === item.id) {
        error.value = toMessage(reason)
        expandedFailedChapterId.value = ''
      }
    } finally {
      if (loadingFailedChapterId.value === item.id) {
        loadingFailedChapterId.value = ''
      }
    }
  }

  async function retryItem(item: DiscoveryQueueItemSummary): Promise<void> {
    error.value = ''
    retryingId.value = item.id
    try {
      const result = await window.novelTracker.retryDiscoveryQueueItem(item.id)
      if (!result.ok) error.value = result.error
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      retryingId.value = ''
    }
  }

  async function forceRetryItem(item: DiscoveryQueueItemSummary): Promise<void> {
    error.value = ''
    notice.value = ''
    retryingId.value = item.id
    try {
      const result = await window.novelTracker.forceRetryDiscoveryQueueItem(item.id)
      if (!result.ok) {
        error.value = result.error
        return
      }
      notice.value = `Restarted chapter discovery for ${item.title}.`
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      retryingId.value = ''
    }
  }

  async function openItemInBrowser(item: DiscoveryQueueItemSummary): Promise<void> {
    error.value = ''
    notice.value = ''
    browserOpeningId.value = item.id
    browserReadyId.value = ''
    try {
      const failedChapter = item.downloadOptions ? item.failedChapters[0] : undefined
      const verificationUrl = failedChapter?.url ?? item.sourceUrl
      const result = await window.novelTracker.openVerificationBrowser(verificationUrl)
      if (!result.ok) {
        error.value = result.error
        return
      }
      browserReadyId.value = item.id
      const nextAction = item.status === 'paused' ? 'resume' : 'retry'
      notice.value = failedChapter
        ? `Opened failed chapter "${failedChapter.title}" in Chromium. Complete any verification there, then ${nextAction} the EPUB job.`
        : `Opened ${item.title} in Chromium. Complete any sign-in or verification manually, then ${nextAction} the EPUB job.`
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      browserOpeningId.value = ''
    }
  }

  async function retryItemWithBrowser(item: DiscoveryQueueItemSummary): Promise<void> {
    error.value = ''
    notice.value = ''
    browserRetryingId.value = item.id
    try {
      const result = await window.novelTracker.retryDiscoveryQueueItemWithBrowser(item.id)
      if (!result.ok) {
        error.value = result.error
        return
      }
      notice.value = `Retried discovery for ${item.title} using the browser session.`
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      browserRetryingId.value = ''
    }
  }

  async function cancelQueueDiscovery(item: DiscoveryQueueItemSummary): Promise<void> {
    error.value = ''
    notice.value = ''
    cancelingDiscoveryId.value = item.id
    let cancellationRequested = false
    try {
      const result = await window.novelTracker.cancelDiscoveryQueueItem(item.id)
      if (!result.ok) {
        error.value = result.error
        return
      }
      cancellationRequested = true
      notice.value = `Stopping discovery for ${item.title}.`
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      if (!cancellationRequested) cancelingDiscoveryId.value = ''
    }
  }

  async function runDownloadAction(
    item: DiscoveryQueueItemSummary,
    action: 'retry' | 'pause' | 'resume' | 'cancel'
  ): Promise<void> {
    error.value = ''
    notice.value = ''
    downloadActionId.value = item.id
    let shouldRefresh = false
    try {
      const result =
        action === 'retry'
          ? await window.novelTracker.retryEpub(item.id)
          : action === 'pause'
            ? await window.novelTracker.pauseEpub(item.id)
            : action === 'resume'
              ? await window.novelTracker.resumeEpub(item.id)
              : await window.novelTracker.cancelEpub(item.id)
      if (!result.ok) {
        error.value = result.error
        return
      }
      if (action === 'cancel') notice.value = `Cancelled the EPUB job for ${item.title}.`
      else if (action === 'pause') notice.value = `Paused the EPUB job for ${item.title}.`
      else if (action === 'resume') notice.value = `Resumed the EPUB job for ${item.title}.`
      else notice.value = `Queued ${item.title} for retry.`
      shouldRefresh = true
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      downloadActionId.value = ''
    }
    if (shouldRefresh) void deps.refreshQueue()
  }

  async function recoverQueueItem(item: DiscoveryQueueItemSummary): Promise<void> {
    error.value = ''
    notice.value = ''
    downloadActionId.value = item.id
    try {
      const result = await window.novelTracker.recoverEpubQueueItem(item.id)
      if (!result.ok) {
        error.value = result.error
        return
      }
      notice.value = item.downloadOptions
        ? `Restored saved job history and queued ${item.title} without rediscovering chapters.`
        : `Restarted chapter discovery for ${item.title} using its saved source URL.`
      await deps.refreshQueue()
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      downloadActionId.value = ''
    }
  }

  async function repackageOffline(item: DiscoveryQueueItemSummary): Promise<void> {
    error.value = ''
    notice.value = ''
    downloadActionId.value = item.id
    try {
      const result = await window.novelTracker.repackageEpub(item.id)
      if (!result.ok) {
        error.value = result.error
        return
      }
      notice.value = `Queued ${item.title} for offline repackaging from saved content.`
      await deps.refreshQueue()
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      downloadActionId.value = ''
    }
  }

  async function saveAvailableChapters(item: DiscoveryQueueItemSummary): Promise<void> {
    error.value = ''
    notice.value = ''
    downloadActionId.value = item.id
    try {
      const result = await window.novelTracker.saveAvailableChaptersEpub(item.id)
      if (!result.ok) {
        error.value = result.error
        return
      }
      notice.value = `Queued ${item.title} to package its available saved chapters.`
      await deps.refreshQueue()
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      downloadActionId.value = ''
    }
  }

  async function openQueueItem(item: DiscoveryQueueItemSummary): Promise<void> {
    error.value = ''
    const result = await window.novelTracker.getDiscoveryQueueItem(item.id)
    if (!result.ok) {
      error.value = result.error
      return
    }
    deps.openItem(result.value)
  }

  async function moveQueuedJob(
    item: DiscoveryQueueItemSummary,
    direction: 'up' | 'down' | 'top' | 'bottom'
  ): Promise<void> {
    error.value = ''
    downloadActionId.value = item.id
    try {
      const result = await window.novelTracker.moveQueuedEpub(item.id, direction)
      if (!result.ok) error.value = result.error
      else await deps.refreshQueue()
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      downloadActionId.value = ''
    }
  }

  async function acceptRecommendations(item: DiscoveryQueueItemSummary): Promise<void> {
    error.value = ''
    notice.value = ''
    try {
      const result = await window.novelTracker.acceptQueueRecommendations(item.id)
      if (!result.ok) {
        error.value = result.error
        return
      }
      notice.value = `Applied archive-aware suggestions for ${item.title}. Review the selected chapters before queueing the EPUB.`
    } catch (reason) {
      error.value = toMessage(reason)
    }
  }

  async function refreshItem(
    item: DiscoveryQueueItemSummary,
    parserMode?: SiteExtractionMode
  ): Promise<void> {
    error.value = ''
    notice.value = ''
    refreshingId.value = item.id
    try {
      const result = await window.novelTracker.refreshDiscoveryQueueItem(item.id, parserMode)
      if (!result.ok) {
        error.value = result.error
      } else if (parserMode !== undefined) {
        deps.clearParserModeDraft(item.id)
      }
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      refreshingId.value = ''
    }
  }

  async function changeSourceUrl(
    item: DiscoveryQueueItemSummary,
    url: string
  ): Promise<boolean> {
    error.value = ''
    notice.value = ''
    refreshingId.value = item.id
    try {
      const result = await window.novelTracker.updateDiscoveryQueueSourceUrl(item.id, url)
      if (!result.ok) {
        error.value = result.error
        return false
      }
      deps.clearParserModeDraft(item.id)
      notice.value = `Changed the source URL for ${item.title} and restarted chapter discovery. Review the refreshed chapters before queueing.`
      return true
    } catch (reason) {
      error.value = toMessage(reason)
      return false
    } finally {
      refreshingId.value = ''
    }
  }

  async function loadMissingChapters(
    item: DiscoveryQueueItemSummary
  ): Promise<FailedQueueChapter[] | null> {
    error.value = ''
    try {
      const result = await window.novelTracker.getFailedQueueChapters(item.id)
      if (!result.ok) {
        error.value = result.error
        return null
      }
      return result.value
    } catch (reason) {
      error.value = toMessage(reason)
      return null
    }
  }

  async function removeItem(item: DiscoveryQueueItemSummary): Promise<void> {
    if (!window.confirm(`Remove "${item.title}" from the discovery queue?`)) return
    error.value = ''
    notice.value = ''
    removingId.value = item.id
    try {
      const result = await window.novelTracker.removeDiscoveryQueueItem(item.id)
      if (!result.ok) {
        error.value = result.error
        return
      }
      notice.value = `Removed ${item.title} from the queue.`
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      removingId.value = ''
    }
  }

  return {
    expandedFailedChapterId,
    failedChapterDetails,
    loadingFailedChapterId,
    copySourceUrl,
    toggleFailedChapterDetails,
    retryItem,
    forceRetryItem,
    openItemInBrowser,
    retryItemWithBrowser,
    cancelQueueDiscovery,
    runDownloadAction,
    recoverQueueItem,
    repackageOffline,
    saveAvailableChapters,
    openQueueItem,
    moveQueuedJob,
    acceptRecommendations,
    refreshItem,
    changeSourceUrl,
    loadMissingChapters,
    removeItem
  }
}
