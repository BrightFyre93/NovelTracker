import { ref } from 'vue'
import type { DiscoveryQueueItemSummary } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import type { State } from './queueStatus'

/**
 * Copies the download counts of the completed jobs currently shown, in the
 * Name,Downloaded,Slug text the Android app imports. When the clipboard cannot
 * be written, the text is offered in a box to copy by hand.
 */
export function useQueueAndroidSync(visibleCompletedItems: State<DiscoveryQueueItemSummary[]>) {
  const copyingSync = ref(false)
  const syncFallbackText = ref('')
  const syncMessage = ref('')
  const syncError = ref('')

  async function copyCompletedForAndroid(): Promise<void> {
    const ids = visibleCompletedItems.value.map((item) => item.id)
    if (ids.length === 0 || copyingSync.value) return
    syncMessage.value = ''
    syncError.value = ''
    syncFallbackText.value = ''
    copyingSync.value = true
    try {
      const response = await window.novelTracker.copyQueueDownloadSyncText(ids)
      if (!response.ok) throw new Error(response.error)
      const sync = response.value
      const skipped = sync.skippedCount
        ? ` ${sync.skippedCount.toLocaleString()} job${sync.skippedCount === 1 ? ' was' : 's were'} left out because no downloaded chapter number is known.`
        : ''
      if (sync.copied) {
        syncMessage.value = `Copied the download counts of ${sync.novelCount.toLocaleString()} novels from the ${ids.length.toLocaleString()} completed jobs shown. In the Android app open the ⋮ menu, choose "Update downloads from text…", paste, check the preview, and apply it.${skipped}`
      } else {
        syncFallbackText.value = sync.text
        syncError.value = `The clipboard could not be written. Copy the ${sync.novelCount.toLocaleString()} lines below by hand.${skipped}`
      }
    } catch (reason) {
      syncError.value = toMessage(reason)
    } finally {
      copyingSync.value = false
    }
  }

  function selectSyncText(event: Event): void {
    if (event.target instanceof HTMLTextAreaElement) event.target.select()
  }

  return {
    copyingSync,
    syncFallbackText,
    syncMessage,
    syncError,
    copyCompletedForAndroid,
    selectSyncText
  }
}
