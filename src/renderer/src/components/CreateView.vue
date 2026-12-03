<script setup lang="ts">
import { onBeforeUnmount, onMounted, onUnmounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import Message from 'primevue/message'
import type { DownloadHistoryEntry, EpubOutputPreferences } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import { DEFAULT_EPUB_OUTPUT_PREFERENCES } from '../../../shared/epubOutputOptions'
import { useCreateSession } from '../composables/useCreateSession'
import { useDownloadStore } from '../stores/download'
import CreateChapterReview from './CreateChapterReview.vue'
import CreateOutputCard from './CreateOutputCard.vue'
import CreateSourceCard from './CreateSourceCard.vue'
import RecentJobsCard from './RecentJobsCard.vue'

const emit = defineEmits<{
  /** The job was added to the queue. */
  queued: []
  openConfiguration: []
}>()

const store = useDownloadStore()
const {
  queueSelectionError,
  flushQueueSelectionSave,
  watchQueueSelection,
  resetDiscoveryForm,
  resetDiscoverySourceState,
  resetDiscoveryMetadata
} = useCreateSession()

const outputPreferences = ref<EpubOutputPreferences>({ ...DEFAULT_EPUB_OUTPUT_PREFERENCES })
const downloadHistory = ref<DownloadHistoryEntry[]>([])

const { url, chapters, sourceUrl, error, success } = storeToRefs(store)

watchQueueSelection()

watch(url, async (value) => {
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

  <CreateSourceCard />

  <template v-if="chapters.length > 0">
    <CreateChapterReview />
    <CreateOutputCard
      :output-preferences="outputPreferences"
      @queued="emit('queued')"
      @open-configuration="emit('openConfiguration')"
    />
  </template>

  <RecentJobsCard :history="downloadHistory" />

  <Message v-if="error" :key="error" severity="error" closable class="feedback" @close="error = ''">{{ error }}</Message>
  <Message v-if="success" :key="success" severity="success" closable class="feedback" @close="success = ''">{{ success }}</Message>
</template>
