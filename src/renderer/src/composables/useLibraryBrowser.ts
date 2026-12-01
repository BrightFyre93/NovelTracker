import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import type { VirtualScrollerLazyEvent } from 'primevue/virtualscroller'
import type {
  LibraryFileListItem,
  LibraryFileRecord,
  LibraryIndexOverview,
  LibraryNovelSummary
} from '../../../shared/contracts'
import { toMessage, unwrapResult } from '../../../shared/errors'
import { analyzeLibraryCoverage } from '../../../shared/libraryCoverage'

const NOVEL_SEARCH_DEBOUNCE_MS = 150
const NOVEL_SEARCH_PAGE_SIZE = 100

/**
 * Browsing the library index: the paged, searchable list of novels, the files
 * of the selected novel, and loading chapter titles on demand. The page gives
 * it the index and two callbacks.
 */
export function useLibraryBrowser(callbacks: {
  onError: (message: string) => void
  /** Called whenever the selected novel changes or is cleared. */
  onSelectionReset: () => void
}) {
  const index = shallowRef<LibraryIndexOverview | null>(null)
  const novelSummaries = shallowRef<Array<LibraryNovelSummary | null>>([])
  const totalNovelCount = ref(0)
  const selectedFiles = shallowRef<LibraryFileRecord[]>([])
  const search = ref('')
  const multipleFilesOnly = ref(false)
  const selectedNovel = ref('')
  const selectedNovelSummary = shallowRef<LibraryNovelSummary | null>(null)
  const selectedFileId = ref('')
  const fileListItems = shallowRef<Array<LibraryFileListItem | null>>([])
  const totalFileListCount = ref(0)
  const loadingNovelFiles = ref(false)
  const searchingNovels = ref(false)
  const searchingFiles = ref(false)

  const loadedChapterTitleFiles = new Set<string>()
  const loadingChapterTitleFiles = new Set<string>()
  let novelSearchTimer: ReturnType<typeof setTimeout> | undefined
  let novelSearchRevision = 0
  const loadedNovelPages = new Set<number>()
  const pendingNovelPages = new Map<number, number>()
  let fileSearchRevision = 0
  const loadedFilePages = new Set<number>()
  const pendingFilePages = new Map<number, number>()

  const selectedGroup = computed(() => selectedNovelSummary.value)
  const selectedFile = computed(
    () => selectedFiles.value.find((file) => file.id === selectedFileId.value) ?? null
  )
  const selectedCoverageWarnings = computed(
    () => analyzeLibraryCoverage(selectedFiles.value.filter((file) => file.format === 'EPUB')).warnings
  )

  function clearSelectedNovel(): void {
    fileSearchRevision += 1
    selectedNovel.value = ''
    selectedNovelSummary.value = null
    selectedFileId.value = ''
    selectedFiles.value = []
    loadedChapterTitleFiles.clear()
    fileListItems.value = []
    totalFileListCount.value = 0
    searchingFiles.value = false
    loadedFilePages.clear()
    pendingFilePages.clear()
    loadingNovelFiles.value = false
    callbacks.onSelectionReset()
  }

  function scheduleNovelSearch(): void {
    if (novelSearchTimer) clearTimeout(novelSearchTimer)
    const requestId = ++novelSearchRevision
    searchingNovels.value = true
    novelSearchTimer = setTimeout(() => {
      novelSearchTimer = undefined
      void refreshNovelSummaries(requestId)
    }, NOVEL_SEARCH_DEBOUNCE_MS)
  }

  async function refreshNovelSummaries(requestId?: number): Promise<void> {
    if (novelSearchTimer) {
      clearTimeout(novelSearchTimer)
      novelSearchTimer = undefined
    }
    const activeRequestId = requestId ?? ++novelSearchRevision
    loadedNovelPages.clear()
    pendingNovelPages.clear()
    if (!index.value) {
      if (activeRequestId === novelSearchRevision) {
        novelSummaries.value = []
        totalNovelCount.value = 0
        searchingNovels.value = false
        clearSelectedNovel()
      }
      return
    }
    const selectedNovelKey = selectedNovel.value || undefined
    novelSummaries.value = []
    totalNovelCount.value = 0
    searchingNovels.value = true
    try {
      const result = unwrapResult(
        await window.novelTracker.searchLibraryNovels(
          search.value,
          multipleFilesOnly.value,
          0,
          NOVEL_SEARCH_PAGE_SIZE,
          selectedNovelKey
        )
      )
      if (activeRequestId !== novelSearchRevision) return
      const items: Array<LibraryNovelSummary | null> = Array.from({ length: result.total }, () => null)
      result.items.forEach((novel, position) => {
        items[result.offset + position] = novel
      })
      loadedNovelPages.add(0)
      totalNovelCount.value = result.total
      novelSummaries.value = items
      if (selectedNovelKey && selectedNovel.value === selectedNovelKey) {
        if (result.selectedNovel) {
          selectedNovelSummary.value = result.selectedNovel
          await refreshNovelFileRows()
        } else {
          clearSelectedNovel()
        }
      }
      searchingNovels.value = false
    } catch (reason) {
      if (activeRequestId === novelSearchRevision) {
        callbacks.onError(toMessage(reason))
        searchingNovels.value = false
      }
    }
  }

  function loadNovelRows(event: VirtualScrollerLazyEvent): void {
    if (totalNovelCount.value === 0) return
    const firstPage = Math.floor(event.first / NOVEL_SEARCH_PAGE_SIZE)
    const lastIndex = Math.max(event.first, event.last - 1)
    const lastPage = Math.floor(lastIndex / NOVEL_SEARCH_PAGE_SIZE)
    for (let page = firstPage; page <= lastPage; page += 1) {
      void loadNovelPage(page, novelSearchRevision)
    }
  }

  async function loadNovelPage(page: number, requestId: number): Promise<void> {
    if (
      requestId !== novelSearchRevision ||
      loadedNovelPages.has(page) ||
      pendingNovelPages.get(page) === requestId
    ) {
      return
    }
    pendingNovelPages.set(page, requestId)
    const offset = page * NOVEL_SEARCH_PAGE_SIZE
    try {
      const result = unwrapResult(
        await window.novelTracker.searchLibraryNovels(
          search.value,
          multipleFilesOnly.value,
          offset,
          NOVEL_SEARCH_PAGE_SIZE
        )
      )
      if (requestId !== novelSearchRevision) return
      const items = [...novelSummaries.value]
      result.items.forEach((novel, position) => {
        items[result.offset + position] = novel
      })
      novelSummaries.value = items
      loadedNovelPages.add(page)
    } catch (reason) {
      if (requestId === novelSearchRevision) callbacks.onError(toMessage(reason))
    } finally {
      if (pendingNovelPages.get(page) === requestId) pendingNovelPages.delete(page)
    }
  }

  async function refreshNovelFileRows(): Promise<void> {
    const novelKey = selectedNovel.value
    const requestId = ++fileSearchRevision
    loadedFilePages.clear()
    pendingFilePages.clear()
    fileListItems.value = []
    totalFileListCount.value = 0
    if (!novelKey) {
      searchingFiles.value = false
      return
    }
    searchingFiles.value = true
    try {
      const result = unwrapResult(
        await window.novelTracker.searchLibraryNovelFiles(novelKey, search.value, 0, NOVEL_SEARCH_PAGE_SIZE)
      )
      if (requestId !== fileSearchRevision || selectedNovel.value !== novelKey) return
      const items: Array<LibraryFileListItem | null> = Array.from({ length: result.total }, () => null)
      result.items.forEach((file, position) => {
        items[result.offset + position] = file
      })
      fileListItems.value = items
      totalFileListCount.value = result.total
      loadedFilePages.add(0)
    } catch (reason) {
      if (requestId === fileSearchRevision) callbacks.onError(toMessage(reason))
    } finally {
      if (requestId === fileSearchRevision) searchingFiles.value = false
    }
  }

  function loadFileRows(event: VirtualScrollerLazyEvent): void {
    if (totalFileListCount.value === 0) return
    const firstPage = Math.floor(event.first / NOVEL_SEARCH_PAGE_SIZE)
    const lastIndex = Math.max(event.first, event.last - 1)
    const lastPage = Math.floor(lastIndex / NOVEL_SEARCH_PAGE_SIZE)
    for (let page = firstPage; page <= lastPage; page += 1) {
      void loadFilePage(page, fileSearchRevision, selectedNovel.value)
    }
  }

  async function loadFilePage(page: number, requestId: number, novelKey: string): Promise<void> {
    if (
      requestId !== fileSearchRevision ||
      loadedFilePages.has(page) ||
      pendingFilePages.get(page) === requestId
    ) {
      return
    }
    pendingFilePages.set(page, requestId)
    const offset = page * NOVEL_SEARCH_PAGE_SIZE
    try {
      const result = unwrapResult(
        await window.novelTracker.searchLibraryNovelFiles(novelKey, search.value, offset, NOVEL_SEARCH_PAGE_SIZE)
      )
      if (requestId !== fileSearchRevision || selectedNovel.value !== novelKey) return
      const items = [...fileListItems.value]
      result.items.forEach((file, position) => {
        items[result.offset + position] = file
      })
      fileListItems.value = items
      loadedFilePages.add(page)
    } catch (reason) {
      if (requestId === fileSearchRevision) callbacks.onError(toMessage(reason))
    } finally {
      if (pendingFilePages.get(page) === requestId) pendingFilePages.delete(page)
    }
  }

  function selectFirstNovel(): void {
    const firstNovel = novelSummaries.value.find((novel): novel is LibraryNovelSummary => novel !== null)
    if (!selectedNovel.value && firstNovel) void selectNovel(firstNovel)
    else if (!firstNovel) {
      selectedFiles.value = []
      selectedFileId.value = ''
      loadingNovelFiles.value = false
    }
  }

  async function selectNovel(novel: LibraryNovelSummary): Promise<void> {
    fileSearchRevision += 1
    selectedNovel.value = novel.key
    selectedNovelSummary.value = novel
    selectedFileId.value = ''
    selectedFiles.value = []
    fileListItems.value = []
    totalFileListCount.value = 0
    callbacks.onSelectionReset()
    loadingNovelFiles.value = true
    try {
      const result = await window.novelTracker.getLibraryNovelFiles(novel.key)
      if (!result.ok) {
        callbacks.onError(result.error)
        return
      }
      if (selectedNovel.value === novel.key) {
        selectedFiles.value = result.value
        await refreshNovelFileRows()
      }
    } catch (reason) {
      callbacks.onError(toMessage(reason))
    } finally {
      if (selectedNovel.value === novel.key) loadingNovelFiles.value = false
    }
  }

  /** Selects a file and loads its chapter titles the first time. */
  async function selectFile(fileSummary: LibraryFileListItem | LibraryFileRecord): Promise<void> {
    const file =
      'chapterTitles' in fileSummary
        ? fileSummary
        : selectedFiles.value.find((candidate) => candidate.id === fileSummary.id)
    if (!file) {
      callbacks.onError('The selected library file is no longer available. Refresh the library index and try again.')
      return
    }
    selectedFileId.value = file.id
    if (
      file.format !== 'EPUB' ||
      file.chapterTitleKeys === undefined ||
      loadedChapterTitleFiles.has(file.id) ||
      loadingChapterTitleFiles.has(file.id)
    ) {
      return
    }
    const novelKey = selectedNovel.value
    loadingChapterTitleFiles.add(file.id)
    try {
      const result = await window.novelTracker.getLibraryFileChapterTitles(file.id)
      if (!result.ok) {
        callbacks.onError(result.error)
        return
      }
      if (selectedNovel.value !== novelKey) return
      loadedChapterTitleFiles.add(file.id)
      selectedFiles.value = selectedFiles.value.map((candidate) =>
        candidate.id === file.id ? { ...candidate, chapterTitles: result.value } : candidate
      )
    } catch (reason) {
      callbacks.onError(toMessage(reason))
    } finally {
      loadingChapterTitleFiles.delete(file.id)
    }
  }

  watch([search, multipleFilesOnly], scheduleNovelSearch)
  watch(search, () => {
    if (selectedNovel.value) void refreshNovelFileRows()
  })

  onUnmounted(() => {
    if (novelSearchTimer) clearTimeout(novelSearchTimer)
    novelSearchRevision += 1
  })

  return {
    index,
    novelSummaries,
    totalNovelCount,
    selectedFiles,
    search,
    multipleFilesOnly,
    selectedNovel,
    selectedGroup,
    selectedFile,
    selectedFileId,
    selectedCoverageWarnings,
    fileListItems,
    totalFileListCount,
    loadingNovelFiles,
    searchingNovels,
    searchingFiles,
    clearSelectedNovel,
    refreshNovelSummaries,
    loadNovelRows,
    loadFileRows,
    selectFirstNovel,
    selectNovel,
    selectFile
  }
}
