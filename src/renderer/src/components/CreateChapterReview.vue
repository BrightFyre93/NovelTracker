<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import VirtualScroller from 'primevue/virtualscroller'
import { useChapterActions } from '../composables/useChapterActions'
import { useCreateSession } from '../composables/useCreateSession'
import { useDownloadStore } from '../stores/download'
import ChapterUrlDialog from './ChapterUrlDialog.vue'

const store = useDownloadStore()
const { title, author, language, chapters, parserName, queueItemId, busy, selectedCount } =
  storeToRefs(store)
const { chapterSearch, flushQueueSelectionSave } = useCreateSession()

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
      v-if="filteredChapters.length > 0"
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
    <p v-else class="empty-state">No chapters match this filter.</p>
  </section>

  <ChapterUrlDialog
    :chapter="urlDialogChapter"
    :saving="urlSaving"
    :error="urlError"
    @save="saveChapterUrl"
    @cancel="closeUrlDialog"
  />
</template>
