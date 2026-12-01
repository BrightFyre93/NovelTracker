<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, onUnmounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Message from 'primevue/message'
import VirtualScroller from 'primevue/virtualscroller'
import type {
  DownloadHistoryEntry,
  EpubOutputPreferences,
  QueueEpubOverrides,
  TrackerNovel
} from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import { MAX_EPUB_FILENAME_BASENAME_LENGTH, resolveEpubFilename } from '../../../shared/epubFilename'
import { DEFAULT_EPUB_OUTPUT_PREFERENCES } from '../../../shared/epubOutputOptions'
import { useChapterActions } from '../composables/useChapterActions'
import { useCreateSession } from '../composables/useCreateSession'
import { useDownloadStore } from '../stores/download'
import ChapterUrlDialog from './ChapterUrlDialog.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import RecentJobsCard from './RecentJobsCard.vue'
import TrackerPickerPanel from './TrackerPickerPanel.vue'

const emit = defineEmits<{
  /** The job was added to the queue. */
  queued: []
  openConfiguration: []
}>()

const store = useDownloadStore()
const {
  separateJob,
  chapterSearch,
  trackerVisible,
  queueSelectionError,
  persistQueueSelection,
  flushQueueSelectionSave,
  watchQueueSelection,
  resetDiscoveryForm,
  resetDiscoverySourceState,
  resetDiscoveryMetadata
} = useCreateSession()

const browserBusy = ref(false)
const browserAssistOpen = ref(false)
const browserDiscoveryRunning = ref(false)
const browserPageTitle = ref('')
const browserAssistUrl = ref('')
const outputPreferences = ref<EpubOutputPreferences>({ ...DEFAULT_EPUB_OUTPUT_PREFERENCES })
const trackerCsvPath = ref('')
const downloadHistory = ref<DownloadHistoryEntry[]>([])
const confirmClearBrowser = ref(false)

const {
  url,
  title,
  author,
  language,
  filename,
  chapters,
  chapterSelection,
  sourceUrl,
  parserName,
  outputDirectory,
  queueItemId,
  busy,
  error,
  success,
  selectedCount
} = storeToRefs(store)

const hasCurrentDiscovery = computed(() => Boolean(sourceUrl.value) && url.value.trim() === sourceUrl.value)
const filenamePreview = computed(() => {
  const selected = chapters.value.filter((chapter) => chapterSelection.value.has(chapter.id))
  const suggestion = resolveEpubFilename(outputPreferences.value.filenameTemplate, {
    title: title.value,
    author: author.value,
    filename: title.value,
    firstChapterTitle: selected[0]?.title ?? '',
    lastChapterTitle: selected[selected.length - 1]?.title ?? ''
  })
  if (!separateJob.value || !store.queueItemId) return suggestion
  const suffix = ` (separate ${store.queueItemId.slice(0, 8)})`
  const basename = suggestion.replace(/\.epub$/i, '')
  const prefix = basename
    .slice(0, MAX_EPUB_FILENAME_BASENAME_LENGTH - suffix.length)
    .replace(/[. ]+$/g, '')
  return `${prefix}${suffix}.epub`
})
const filteredChapters = computed(() => {
  const query = chapterSearch.value.trim().toLocaleLowerCase()
  return chapters.value
    .map((chapter, index) => ({ chapter, index }))
    .filter(({ chapter }) => !query || `${chapter.title} ${chapter.url}`.toLocaleLowerCase().includes(query))
})
const chapterFilterActive = computed(() => chapterSearch.value.trim() !== '')

const {
  reorderBusy,
  urlDialogChapter,
  urlSaving,
  urlError,
  reverseSelection,
  copyUrls,
  reverseOrder,
  openUrlDialog,
  closeUrlDialog,
  saveChapterUrl
} = useChapterActions({
  visibleChapters: () => filteredChapters.value.map((entry) => entry.chapter),
  flushSelection: flushQueueSelectionSave
})

watchQueueSelection()

watch(url, async (value) => {
  if (browserAssistUrl.value && value.trim() !== browserAssistUrl.value) {
    browserAssistOpen.value = false
    browserPageTitle.value = ''
    browserAssistUrl.value = ''
  }
  if (sourceUrl.value && value.trim() !== sourceUrl.value) {
    if (!(await flushQueueSelectionSave())) return
    resetDiscoverySourceState()
    resetDiscoveryMetadata()
    store.success = ''
  }
  if (store.trackerRow && value.trim() !== store.trackerSourceUrl) {
    store.trackerRow = null
    store.trackerSourceUrl = ''
  }
})

let removeHistoryListener: (() => void) | undefined
let downloadHistoryRevision = 0

onMounted(async () => {
  removeHistoryListener = window.novelTracker.onDownloadHistoryUpdate((history) => {
    downloadHistoryRevision += 1
    downloadHistory.value = history
  })
  const initialHistoryRevision = downloadHistoryRevision
  void window.novelTracker
    .getDownloadHistory()
    .then((history) => {
      if (downloadHistoryRevision === initialHistoryRevision) downloadHistory.value = history
    })
    .catch((reason: unknown) => {
      store.error = toMessage(reason)
    })

  try {
    // A job that is no longer waiting for review cannot stay open here.
    if (store.queueItemId) {
      const queue = await window.novelTracker.getDiscoveryQueue()
      const currentItem = queue.find((item) => item.id === store.queueItemId)
      if (!currentItem || (currentItem.status !== 'needs-review' && currentItem.status !== 'ready')) {
        if (await flushQueueSelectionSave()) resetDiscoveryForm()
      }
    }
    const settings = await window.novelTracker.getSettings()
    if (settings.outputDirectory) store.outputDirectory = settings.outputDirectory
    outputPreferences.value = { ...settings.epubOutputPreferences }
    trackerCsvPath.value = settings.trackerCsvPath
  } catch (reason) {
    store.error = toMessage(reason)
  }
})

onBeforeUnmount(() => {
  // Leaving the page saves a selection that is still waiting to be saved.
  void flushQueueSelectionSave()
})

onUnmounted(() => {
  removeHistoryListener?.()
})

async function discover(): Promise<void> {
  store.error = ''
  store.success = ''
  store.busy = true
  try {
    const result = await window.novelTracker.discover(store.url)
    if (!result.ok) {
      store.error = result.error
      return
    }
    chapterSearch.value = ''
    store.applyDiscovery(result.value)
  } catch (reason) {
    store.error = toMessage(reason)
  } finally {
    store.busy = false
  }
}

async function openBrowserForVerification(): Promise<void> {
  store.error = ''
  browserBusy.value = true
  try {
    const result = await window.novelTracker.openVerificationBrowser(store.url)
    if (!result.ok) {
      browserAssistOpen.value = false
      browserAssistUrl.value = ''
      store.error = result.error
      return
    }
    browserAssistOpen.value = true
    browserPageTitle.value = result.value.title
    browserAssistUrl.value = store.url.trim()
  } catch (reason) {
    store.error = toMessage(reason)
  } finally {
    browserBusy.value = false
  }
}

async function discoverWithBrowser(): Promise<void> {
  store.error = ''
  store.success = ''
  store.busy = true
  browserBusy.value = true
  try {
    if (!browserAssistOpen.value || browserAssistUrl.value !== store.url.trim()) {
      const session = await window.novelTracker.openVerificationBrowser(store.url)
      if (!session.ok) {
        browserAssistOpen.value = false
        browserAssistUrl.value = ''
        store.error = session.error
        return
      }
      browserAssistOpen.value = true
      browserAssistUrl.value = store.url.trim()
      browserPageTitle.value = session.value.title
      store.success =
        'Visible Chromium is open. Complete any sign-in or verification manually, then click Discover using browser again.'
      return
    }

    browserDiscoveryRunning.value = true
    const result = await window.novelTracker.discoverWithBrowser(store.url)
    if (!result.ok) {
      store.error = result.error
      if (result.error.includes('Open the visible browser')) {
        browserAssistOpen.value = false
        browserAssistUrl.value = ''
      }
      return
    }
    chapterSearch.value = ''
    store.applyDiscovery({
      ...result.value,
      parserName: `${result.value.parserName} (browser-assisted)`
    })
    store.success =
      'Browser-assisted discovery completed. Browser cookies are used only for browser-assisted requests.'
  } catch (reason) {
    store.error = toMessage(reason)
  } finally {
    store.busy = false
    browserBusy.value = false
    browserDiscoveryRunning.value = false
  }
}

async function cancelBrowserDiscovery(): Promise<void> {
  try {
    await window.novelTracker.cancelBrowserDiscovery()
  } catch (reason) {
    store.error = toMessage(reason)
  }
}

async function clearBrowserData(): Promise<void> {
  confirmClearBrowser.value = false
  store.error = ''
  store.success = ''
  browserBusy.value = true
  try {
    const result = await window.novelTracker.clearBrowserSession()
    if (!result.ok) {
      store.error = result.error
      return
    }
    browserAssistOpen.value = false
    browserPageTitle.value = ''
    browserAssistUrl.value = ''
    store.success = 'Saved browser session data was cleared.'
  } catch (reason) {
    store.error = toMessage(reason)
  } finally {
    browserBusy.value = false
  }
}

function openTrackerPicker(): void {
  store.error = ''
  trackerVisible.value = true
}

function handleTrackerFailure(message: string): void {
  store.error = message
}

async function chooseTrackerNovel(novel: TrackerNovel, chosenUrl: string): Promise<void> {
  const chosenSource = novel.sources.find((candidate) => candidate.url === chosenUrl)
  if (chosenSource && !chosenSource.valid) {
    store.error = 'This tracker row has an invalid URL. Enter a valid URL manually.'
    return
  }

  if (!(await flushQueueSelectionSave())) return
  resetDiscoverySourceState()
  store.title = novel.siteTitle || novel.title
  store.author = novel.author
  store.url = chosenUrl
  store.trackerRow = {
    stableId: novel.stableId,
    rowNumber: novel.rowNumber,
    title: novel.title,
    csvPath: trackerCsvPath.value
  }
  store.trackerSourceUrl = chosenUrl
  store.error = chosenUrl ? '' : 'This tracker row has no source URL. Enter a URL manually.'
  store.success = ''
  trackerVisible.value = false
}

async function createEpub(): Promise<void> {
  store.error = ''
  store.success = ''
  if (!(await flushQueueSelectionSave())) return
  if (!(await persistQueueSelection())) return
  store.busy = true
  const queuedTitle = store.title
  try {
    if (!store.queueItemId) {
      store.error = 'Select a saved discovery before queueing an EPUB.'
      return
    }
    const overrides: QueueEpubOverrides = {
      title: store.title,
      author: store.author,
      description: store.description,
      coverUrl: store.coverUrl,
      alternativeNames: [...store.alternativeNames],
      genres: [...store.genres],
      source: store.source,
      novelStatus: store.novelStatus,
      language: store.language,
      filename: store.filename.trim(),
      outputDirectory: store.outputDirectory
    }
    const result = await window.novelTracker.enqueueEpubFromSnapshot(store.queueItemId, overrides)
    if (!result.ok) {
      store.error = result.error
      return
    }
    resetDiscoveryForm()
    store.success = `EPUB job queued for ${queuedTitle}. Track progress and controls in the Queue.`
    emit('queued')
  } catch (reason) {
    store.error = toMessage(reason)
  } finally {
    store.busy = false
  }
}

function toggleAll(selected: boolean): void {
  store.selectAllChapters(selected)
}

function selectBoundaryChapter(boundary: 'first' | 'last'): void {
  store.selectBoundaryChapter(boundary)
}

function isChapterSelected(id: string): boolean {
  return store.chapterSelection.has(id)
}

function updateChapterSelection(id: string, event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return
  store.setChapterSelected(id, input.checked)
}
</script>

<template>
  <Message
    v-if="queueSelectionError"
    :key="queueSelectionError"
    severity="error"
    closable
    class="feedback"
    @close="queueSelectionError = ''"
  >
    {{ queueSelectionError }}
  </Message>

  <section class="intro">
    <p class="eyebrow">FROM WEBSITE TO EPUB</p>
    <h2>Prepare a personal EPUB from a novel URL</h2>
    <p>Review the book details and chapter order, then add the job to the queue.</p>
  </section>

  <section class="card source-card" aria-labelledby="source-heading">
    <div class="section-heading">
      <div>
        <p class="step-label">STEP 1</p>
        <h3 id="source-heading">Find chapters</h3>
      </div>
    </div>
    <label class="field-label" for="source-url">Novel page or direct chapter URL</label>
    <div class="url-row">
      <InputText
        id="source-url"
        v-model="url"
        class="url-input"
        :disabled="busy || browserBusy"
        placeholder="https://example.com/novel"
        autocomplete="url"
        @keydown.enter="discover"
      />
      <Button
        icon="pi pi-search"
        title="Discover chapters"
        aria-label="Discover chapters"
        :loading="busy"
        :disabled="busy || !url.trim()"
        @click="discover"
      />
    </div>
    <div class="browser-assist-actions">
      <Button
        icon="pi pi-external-link"
        title="Open verification browser"
        aria-label="Open verification browser"
        severity="secondary"
        outlined
        :loading="browserBusy && !busy"
        :disabled="busy || browserBusy || !url.trim()"
        @click="openBrowserForVerification"
      />
      <Button
        icon="pi pi-globe"
        :title="browserAssistOpen && browserAssistUrl === url.trim() ? 'Discover using browser' : 'Open browser for discovery'"
        :aria-label="browserAssistOpen && browserAssistUrl === url.trim() ? 'Discover using browser' : 'Open browser for discovery'"
        severity="secondary"
        outlined
        :loading="browserBusy && busy"
        :disabled="busy || browserBusy || !url.trim()"
        @click="discoverWithBrowser"
      />
      <Button
        v-if="browserDiscoveryRunning"
        icon="pi pi-times"
        title="Cancel browser discovery"
        aria-label="Cancel browser discovery"
        severity="danger"
        text
        @click="cancelBrowserDiscovery"
      />
      <Button
        icon="pi pi-trash"
        title="Clear browser session"
        aria-label="Clear browser session"
        severity="secondary"
        text
        :disabled="busy || browserBusy"
        @click="confirmClearBrowser = true"
      />
    </div>
    <p class="help-text">
      Browser-assisted mode opens visible Chromium for manual sign-in, consent, or verification. If it is not already open for this URL, clicking the browser button opens it; complete verification yourself, then click again to discover. Site cookies stay in the browser and are not copied to the HTTP client.
      <template v-if="browserAssistOpen"> Browser ready<template v-if="browserPageTitle">: {{ browserPageTitle }}</template>.</template>
    </p>
    <div class="tracker-picker-toggle">
      <Button
        icon="pi pi-list"
        title="Browse tracker CSV"
        aria-label="Browse tracker CSV"
        severity="secondary"
        text
        size="small"
        :disabled="busy"
        @click="openTrackerPicker"
      />
    </div>
    <TrackerPickerPanel
      v-if="trackerVisible"
      @choose="chooseTrackerNovel"
      @close="trackerVisible = false"
      @failed="handleTrackerFailure"
    />
    <p v-if="parserName.startsWith('NovelFull')" class="help-text">
      {{ parserName }} index pages are collected in reading order. Chapter text is fetched when the queued job runs.
    </p>
  </section>

  <template v-if="chapters.length > 0">
    <section class="card metadata-card" aria-labelledby="metadata-heading">
      <div class="section-heading">
        <div>
          <p class="step-label">STEP 2</p>
          <h3 id="metadata-heading">Review details</h3>
        </div>
        <span class="count-pill">{{ selectedCount }} of {{ chapters.length }} selected</span>
      </div>
      <div class="metadata-grid">
        <div>
          <label class="field-label" for="novel-title">Title</label>
          <InputText id="novel-title" v-model="title" class="full-input" maxlength="300" :disabled="busy" />
        </div>
        <div>
          <label class="field-label" for="novel-author">Author</label>
          <InputText id="novel-author" v-model="author" class="full-input" maxlength="300" placeholder="Optional" :disabled="busy" />
        </div>
        <div>
          <label class="field-label" for="novel-language">Language</label>
          <InputText id="novel-language" v-model="language" class="full-input" maxlength="20" placeholder="en" :disabled="busy" />
        </div>
      </div>

      <div class="chapter-toolbar">
        <div>
          <h4>Discovered chapters</h4>
          <p>{{ parserName }} · {{ chapters.length.toLocaleString() }} chapters · source order</p>
        </div>
        <div class="toolbar-actions">
          <Button
            icon="pi pi-angle-double-up"
            title="Select first chapter only"
            aria-label="Select first chapter only"
            severity="secondary"
            text
            size="small"
            :disabled="busy || chapters.length === 0"
            @click="selectBoundaryChapter('first')"
          />
          <Button
            icon="pi pi-angle-double-down"
            title="Select last chapter only"
            aria-label="Select last chapter only"
            severity="secondary"
            text
            size="small"
            :disabled="busy || chapters.length === 0"
            @click="selectBoundaryChapter('last')"
          />
          <Button
            icon="pi pi-check-square"
            title="Select all chapters"
            aria-label="Select all chapters"
            severity="secondary"
            text
            size="small"
            :disabled="busy"
            @click="toggleAll(true)"
          />
          <Button
            icon="pi pi-times"
            title="Clear chapter selection"
            aria-label="Clear chapter selection"
            severity="secondary"
            text
            size="small"
            :disabled="busy"
            @click="toggleAll(false)"
          />
          <Button
            icon="pi pi-arrow-right-arrow-left"
            :title="chapterFilterActive ? 'Reverse selection of the filtered chapters' : 'Reverse selection of all chapters'"
            :aria-label="chapterFilterActive ? 'Reverse selection of the filtered chapters' : 'Reverse selection of all chapters'"
            severity="secondary"
            text
            size="small"
            :disabled="busy || chapters.length === 0"
            @click="reverseSelection(chapterFilterActive ? 'visible' : 'all')"
          />
          <Button
            icon="pi pi-sort-alt"
            title="Reverse chapter order"
            aria-label="Reverse chapter order"
            severity="secondary"
            text
            size="small"
            :loading="reorderBusy"
            :disabled="busy || reorderBusy || !queueItemId || chapters.length === 0"
            @click="reverseOrder"
          />
          <Button
            icon="pi pi-copy"
            title="Copy selected chapter URLs"
            aria-label="Copy selected chapter URLs"
            severity="secondary"
            text
            size="small"
            :disabled="busy || selectedCount === 0"
            @click="copyUrls('selected')"
          />
          <Button
            icon="pi pi-clone"
            title="Copy all chapter URLs"
            aria-label="Copy all chapter URLs"
            severity="secondary"
            text
            size="small"
            :disabled="busy || chapters.length === 0"
            @click="copyUrls('all')"
          />
        </div>
      </div>
      <div class="chapter-filter-row">
        <InputText
          v-model="chapterSearch"
          class="full-input"
          placeholder="Filter chapters by title or URL"
          aria-label="Filter chapters by title or URL"
        />
        <span class="help-text">Showing {{ filteredChapters.length.toLocaleString() }} of {{ chapters.length.toLocaleString() }}</span>
      </div>
      <VirtualScroller
        :items="filteredChapters"
        :itemSize="80"
        class="chapter-list"
        aria-label="Select chapters to include"
      >
        <template #item="{ item: entry }">
          <label class="chapter-row">
            <input
              type="checkbox"
              class="chapter-checkbox"
              :checked="isChapterSelected(entry.chapter.id)"
              :aria-label="`Include ${entry.chapter.title}`"
              :disabled="busy"
              @change="updateChapterSelection(entry.chapter.id, $event)"
            />
            <span class="chapter-order">{{ String(entry.index + 1).padStart(2, '0') }}</span>
            <span class="chapter-detail">
              <span class="chapter-title">{{ entry.chapter.title }}</span>
              <span class="chapter-url">{{ entry.chapter.url }}</span>
              <span v-if="entry.chapter.archiveStatus" class="chapter-archive-status">
                {{ entry.chapter.archiveStatus }} archive coverage
                <template v-if="entry.chapter.chapterNumber !== null && entry.chapter.chapterNumber !== undefined"> · chapter {{ entry.chapter.chapterNumber }}</template>
                <template v-if="entry.chapter.archiveGap"> · unresolved earlier gap</template>
                <template v-if="entry.chapter.archiveSources?.length"> · {{ entry.chapter.archiveSources.join(', ') }}</template>
              </span>
              <span v-else-if="entry.chapter.recommended === false" class="chapter-archive-status">Not recommended</span>
            </span>
            <Button
              v-if="queueItemId"
              class="chapter-row-edit"
              icon="pi pi-pencil"
              :title="`Edit URL of ${entry.chapter.title}`"
              :aria-label="`Edit URL of ${entry.chapter.title}`"
              severity="secondary"
              text
              rounded
              size="small"
              :disabled="busy"
              @click.stop.prevent="openUrlDialog(entry.chapter)"
            />
          </label>
        </template>
      </VirtualScroller>
    </section>

    <section class="card output-card" aria-labelledby="output-heading">
      <div class="section-heading">
        <div>
          <p class="step-label">STEP 3</p>
          <h3 id="output-heading">Queue EPUB</h3>
        </div>
      </div>
      <p class="help-text">
        Uses global EPUB defaults from Configuration. Filename preview: {{ filenamePreview }}
      </p>
      <div class="filename-field">
        <label class="field-label" for="epub-filename">EPUB filename</label>
        <InputText
          id="epub-filename"
          v-model="filename"
          class="full-input"
          maxlength="255"
          :placeholder="filenamePreview"
          :disabled="busy"
        />
        <p class="help-text">
          {{ separateJob ? 'A unique name is suggested for this separate source job; existing files are still protected.' : 'Leave blank to use the suggested name.' }}
        </p>
      </div>
      <div class="output-row">
        <div class="folder-summary">
          <span class="folder-icon" aria-hidden="true">↳</span>
          <div>
            <span class="field-label">Default EPUB output folder</span>
            <span class="folder-path">{{ outputDirectory || 'Set a folder in Configuration' }}</span>
          </div>
        </div>
        <Button
          icon="pi pi-cog"
          title="Open Configuration"
          aria-label="Open Configuration"
          severity="secondary"
          outlined
          :disabled="busy"
          @click="emit('openConfiguration')"
        />
      </div>
      <div class="create-row">
        <p class="help-text">If an EPUB with this name already exists, it will be overwritten.</p>
        <Button
          icon="pi pi-book"
          title="Add to EPUB queue"
          aria-label="Add to EPUB queue"
          :loading="busy"
          :disabled="busy || selectedCount === 0 || !title.trim() || !outputDirectory || !hasCurrentDiscovery"
          @click="createEpub"
        />
      </div>
    </section>
  </template>

  <RecentJobsCard :history="downloadHistory" />

  <Message v-if="error" :key="error" severity="error" closable class="feedback" @close="error = ''">{{ error }}</Message>
  <Message v-if="success" :key="success" severity="success" closable class="feedback" @close="success = ''">{{ success }}</Message>

  <ConfirmDialog
    :open="confirmClearBrowser"
    title="Clear browser session?"
    message="Saved browser cookies and site data for NovelTracker will be removed. Other app settings are not changed."
    confirm-label="Clear session"
    @confirm="clearBrowserData"
    @cancel="confirmClearBrowser = false"
  />
  <ChapterUrlDialog
    :chapter="urlDialogChapter"
    :saving="urlSaving"
    :error="urlError"
    @save="saveChapterUrl"
    @cancel="closeUrlDialog"
  />
</template>
