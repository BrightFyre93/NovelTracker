import { ref } from 'vue'
import { toMessage, unwrapResult } from '../../../shared/errors'
import type { LibraryFeedback } from './useLibraryScan'

/**
 * Copies every novel's download count in the Name,Downloaded,Slug text the
 * Android app imports. When the clipboard cannot be written, the text is
 * offered in a box to copy by hand.
 */
export function useLibraryDownloadSync(feedback: LibraryFeedback) {
  const { error, success } = feedback
  const copyingSync = ref(false)
  const syncFallbackText = ref('')

  async function copyDownloadCounts(): Promise<void> {
    error.value = ''
    success.value = ''
    syncFallbackText.value = ''
    copyingSync.value = true
    try {
      const sync = unwrapResult(await window.novelTracker.copyDownloadSyncText())
      const skipped = sync.skippedCount
        ? ` ${sync.skippedCount.toLocaleString()} novel${sync.skippedCount === 1 ? ' was' : 's were'} left out because no downloaded chapter number is known.`
        : ''
      if (sync.copied) {
        success.value = `Copied the download counts of ${sync.novelCount.toLocaleString()} novels. In the Android app open the ⋮ menu, choose "Update downloads from text…", paste, check the preview, and apply it.${skipped}`
      } else {
        syncFallbackText.value = sync.text
        error.value = `The clipboard could not be written. Copy the ${sync.novelCount.toLocaleString()} lines below by hand.${skipped}`
      }
    } catch (reason) {
      error.value = toMessage(reason)
    } finally {
      copyingSync.value = false
    }
  }

  function selectSyncText(event: Event): void {
    if (event.target instanceof HTMLTextAreaElement) event.target.select()
  }

  return { copyingSync, syncFallbackText, copyDownloadCounts, selectSyncText }
}
