import { ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import type { ChapterSelectionUpdate, DiscoveryQueueItem } from '../../../shared/contracts'
import { encodeChapterSelection } from '../../../shared/chapterSelection'
import { QUEUE_SELECTION_SAVE_DEBOUNCE_MS } from '../../../shared/constants'
import { toMessage, unwrapResult } from '../../../shared/errors'
import { useDownloadStore } from '../stores/download'

// These few values belong to the Prepare EPUB session, which outlives the page
// component (the Queue page opens a job in it), so they are shared here.
const separateJob = ref(false)
const chapterSearch = ref('')
const trackerVisible = ref(false)
const queueSelectionError = ref('')
let queueSelectionTimer: ReturnType<typeof setTimeout> | undefined

/**
 * The Prepare EPUB session: the discovery being reviewed (kept in the download
 * store) and the saving of its chapter selection. Used by the Prepare page and
 * by the shell, which opens a queued job in it.
 */
export function useCreateSession() {
  const store = useDownloadStore()

  async function persistQueueSelection(
    id = store.queueItemId,
    selection: ChapterSelectionUpdate = encodeChapterSelection(store.chapters, store.chapterSelection)
  ): Promise<boolean> {
    if (!id || id !== store.queueItemId) return true
    try {
      unwrapResult(await window.novelTracker.updateDiscoveryQueueSelection(id, selection))
      queueSelectionError.value = ''
      return true
    } catch (reason) {
      queueSelectionError.value = toMessage(reason)
      return false
    }
  }

  /** Saves the pending selection now; false when saving failed. */
  async function flushQueueSelectionSave(): Promise<boolean> {
    if (queueSelectionTimer) {
      clearTimeout(queueSelectionTimer)
      queueSelectionTimer = undefined
    }
    if (!store.queueItemId) return true
    return persistQueueSelection(
      store.queueItemId,
      encodeChapterSelection(store.chapters, store.chapterSelection)
    )
  }

  /** Saves the selection shortly after it stops changing. */
  function watchQueueSelection(): void {
    const { chapters, chapterSelection } = storeToRefs(store)
    watch([chapters, chapterSelection], ([updatedChapters, selectedIds]) => {
      const id = store.queueItemId
      if (!id) return
      const encoded = encodeChapterSelection(updatedChapters, selectedIds)
      if (queueSelectionTimer) clearTimeout(queueSelectionTimer)
      queueSelectionTimer = setTimeout(() => {
        queueSelectionTimer = undefined
        if (store.queueItemId !== id) return
        void persistQueueSelection(id, encoded)
      }, QUEUE_SELECTION_SAVE_DEBOUNCE_MS)
    })
  }

  function resetDiscoverySourceState(): void {
    queueSelectionError.value = ''
    store.queueItemId = ''
    separateJob.value = false
    store.sourceUrl = ''
    store.chapters = []
    store.chapterSelection = new Set()
    store.parserName = ''
    store.filename = ''
  }

  function resetDiscoveryMetadata(): void {
    store.title = ''
    store.author = ''
    store.description = ''
    store.coverUrl = ''
    store.alternativeNames = []
    store.genres = []
    store.source = ''
    store.novelStatus = ''
  }

  function resetDiscoveryForm(): void {
    resetDiscoverySourceState()
    resetDiscoveryMetadata()
    store.url = ''
    store.trackerRow = null
    store.trackerSourceUrl = ''
    chapterSearch.value = ''
    trackerVisible.value = false
  }

  /** Loads a queued job into the session. Returns false when saving the previous selection failed. */
  async function openQueueItem(item: DiscoveryQueueItem): Promise<boolean> {
    if (!(await flushQueueSelectionSave())) return false
    resetDiscoveryForm()
    store.url = item.sourceUrl
    store.sourceUrl = item.sourceUrl
    store.title = item.title
    store.author = item.author
    store.description = item.description
    store.coverUrl = item.coverUrl
    store.alternativeNames = [...item.alternativeNames]
    store.genres = [...item.genres]
    store.source = item.source
    store.novelStatus = item.novelStatus
    store.language = item.detectedLanguage || 'en'
    store.parserName = item.parserName
    store.chapters = item.chapters.map(({ selected: _selected, ...chapter }) => chapter)
    store.chapterSelection = new Set(
      item.chapters.filter((chapter) => chapter.selected).map((chapter) => chapter.id)
    )
    store.queueItemId = item.id
    separateJob.value = item.separateJob ?? false
    store.filename = ''
    store.trackerRow = item.trackerRow ? { ...item.trackerRow } : null
    store.trackerSourceUrl = item.trackerRow ? item.sourceUrl : ''
    store.error = ''
    store.success = ''
    return true
  }

  return {
    separateJob,
    chapterSearch,
    trackerVisible,
    queueSelectionError,
    persistQueueSelection,
    flushQueueSelectionSave,
    watchQueueSelection,
    resetDiscoverySourceState,
    resetDiscoveryMetadata,
    resetDiscoveryForm,
    openQueueItem
  }
}
