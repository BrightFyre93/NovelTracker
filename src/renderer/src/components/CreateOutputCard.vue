<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import type { EpubOutputPreferences, QueueEpubOverrides } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import { MAX_EPUB_FILENAME_BASENAME_LENGTH, resolveEpubFilename } from '../../../shared/epubFilename'
import { useCreateSession } from '../composables/useCreateSession'
import { useDownloadStore } from '../stores/download'

const props = defineProps<{
  outputPreferences: EpubOutputPreferences
}>()

const emit = defineEmits<{
  /** The job was added to the queue. */
  queued: []
  openConfiguration: []
}>()

const store = useDownloadStore()
const { url, title, author, filename, chapters, chapterSelection, sourceUrl, outputDirectory, busy, selectedCount } =
  storeToRefs(store)
const { separateJob, persistQueueSelection, flushQueueSelectionSave, resetDiscoveryForm } =
  useCreateSession()

const hasCurrentDiscovery = computed(() => Boolean(sourceUrl.value) && url.value.trim() === sourceUrl.value)
const filenamePreview = computed(() => {
  const selected = chapters.value.filter((chapter) => chapterSelection.value.has(chapter.id))
  const suggestion = resolveEpubFilename(props.outputPreferences.filenameTemplate, {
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
</script>

<template>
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
