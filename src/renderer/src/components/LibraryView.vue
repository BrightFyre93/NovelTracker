<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import Button from 'primevue/button'
import Message from 'primevue/message'
import VirtualScroller from 'primevue/virtualscroller'
import type { LibraryFileRecord } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import { useLibraryBrowser } from '../composables/useLibraryBrowser'
import { useLibraryDownloadSync } from '../composables/useLibraryDownloadSync'
import { useLibraryScan } from '../composables/useLibraryScan'
import { useLibraryStore } from '../stores/library'
import ConfirmDialog from './ConfirmDialog.vue'
import LegacyMoveDialog from './LegacyMoveDialog.vue'
import LibraryCoverageWarnings from './LibraryCoverageWarnings.vue'
import LibraryEmptyNotice from './LibraryEmptyNotice.vue'
import LibraryFileDetail from './LibraryFileDetail.vue'
import LibraryHealthPanel from './LibraryHealthPanel.vue'
import LibraryMergePanel from './LibraryMergePanel.vue'
import LibraryNovelList from './LibraryNovelList.vue'
import LibrarySyncFallback from './LibrarySyncFallback.vue'
import TrackerSyncPanel from './TrackerSyncPanel.vue'

const NOVEL_ROW_HEIGHT = 80
const FILE_ROW_HEIGHT = 52
const MIN_LIST_HEIGHT = 160
const MAX_LIST_HEIGHT = 560

const emit = defineEmits<{
  openConfiguration: []
}>()

const libraryState = useLibraryStore()
const libraryRoot = ref('')
const outputDirectory = ref('')
const merging = ref(false)
const repairing = ref(false)
const mergeFileIds = ref<string[]>([])
const mergePanel = ref<InstanceType<typeof LibraryMergePanel> | null>(null)
const error = ref('')
const success = ref('')
const feedback = { error, success }
const showHealth = ref(false)
const showTrackerSync = ref(false)
// True until the saved index has been read, so the page does not claim there is no index meanwhile.
const loadingIndex = ref(true)

const {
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
} = useLibraryBrowser({
  onError: (message) => {
    error.value = message
  },
  onSelectionReset: () => {
    mergeFileIds.value = []
  }
})

const {
  backupDate,
  restoringBackup,
  confirmRestore,
  pendingMove,
  decideLegacyMove,
  scan,
  askRestoreBackup,
  restoreBackup
} = useLibraryScan({
  feedback,
  index,
  libraryRoot,
  clearSelectedNovel,
  refreshNovelSummaries,
  selectFirstNovel
})

const { copyingSync, syncFallbackText, copyDownloadCounts } = useLibraryDownloadSync(feedback)

const busy = computed(
  () => libraryState.scanning || restoringBackup.value || merging.value || repairing.value
)

function virtualListHeight(itemCount: number, itemHeight: number): string {
  const height = Math.min(MAX_LIST_HEIGHT, Math.max(MIN_LIST_HEIGHT, itemCount * itemHeight))
  return `${height}px`
}
const novelListHeight = computed(() => virtualListHeight(totalNovelCount.value, NOVEL_ROW_HEIGHT))
const libraryFileListHeight = computed(() => virtualListHeight(totalFileListCount.value, FILE_ROW_HEIGHT))

let removeProgressListener: (() => void) | undefined

onMounted(async () => {
  removeProgressListener = window.novelTracker.onLibraryProgress((value) => {
    libraryState.progress = value
  })
  let configuredRoot = ''
  try {
    const settings = await window.novelTracker.getSettings()
    configuredRoot = settings.libraryRoot
    libraryRoot.value = configuredRoot
    outputDirectory.value = settings.outputDirectory
  } catch (reason) {
    error.value = toMessage(reason)
  }
  try {
    const savedIndex = await window.novelTracker.getLibraryIndexSummary()
    index.value =
      savedIndex && (!configuredRoot || savedIndex.libraryRoot === configuredRoot) ? savedIndex : null
    if (index.value) {
      if (!libraryRoot.value) libraryRoot.value = index.value.libraryRoot
      await refreshNovelSummaries()
      selectFirstNovel()
    }
  } catch (reason) {
    if (!error.value) error.value = toMessage(reason)
  }
  try {
    backupDate.value = await window.novelTracker.getLibraryIndexBackupDate()
  } catch (reason) {
    if (!error.value) error.value = toMessage(reason)
  }
  loadingIndex.value = false
})

onUnmounted(() => {
  removeProgressListener?.()
})

async function openFile(file: LibraryFileRecord, reveal: boolean): Promise<void> {
  error.value = ''
  const result = await window.novelTracker.openLibraryPath(file.path, reveal)
  if (!result.ok) error.value = result.error
}

async function repairExistingEpub(fileId: string): Promise<void> {
  error.value = ''
  success.value = ''
  repairing.value = true
  try {
    const result = await window.novelTracker.repairEpub(fileId)
    if (!result.ok) {
      if (!('cancelled' in result)) error.value = result.error
      return
    }
    const imageSummary = result.value.repairedWebpImages
      ? ` Converted ${result.value.repairedWebpImages.toLocaleString()} WebP image(s) to JPEG.`
      : ' No WebP images needed conversion.'
    const coverSummary = result.value.upscaledCover
      ? ' Upscaled the undersized cover to Kindle minimum dimensions; it may appear soft.'
      : ''
    const mimetypeSummary = result.value.fixedMimetype
      ? ' Corrected EPUB mimetype and ZIP ordering.'
      : ''
    const markupSummary = result.value.repairedMarkupChapters
      ? ` Cleaned ${result.value.repairedMarkupChapters.toLocaleString()} chapter(s) that contained page code.`
      : ''
    success.value = `Checked and repaired EPUB copy at ${result.value.outputPath}.${imageSummary}${coverSummary}${mimetypeSummary}${markupSummary} Review it in Kindle Previewer.`
  } catch (reason) {
    error.value = toMessage(reason)
  } finally {
    repairing.value = false
  }
}

async function saveCorrection(correction: {
  novelTitle?: string
  chapterNumbers?: number[]
}): Promise<void> {
  if (!selectedFile.value) return
  error.value = ''
  success.value = ''
  try {
    const result = await window.novelTracker.correctLibraryFile(selectedFile.value.id, correction)
    if (!result.ok) {
      error.value = result.error
      return
    }
    index.value = result.value.index
    search.value = ''
    await refreshNovelSummaries()
    await selectNovel(result.value.novel)
    success.value = 'Library correction saved locally.'
  } catch (reason) {
    error.value = toMessage(reason)
  }
}
</script>

<template>
  <section class="library-page">
    <section class="card" aria-labelledby="library-heading">
      <div class="section-heading">
        <div>
          <p class="step-label">HISTORICAL ARCHIVE</p>
          <h3 id="library-heading">Library index</h3>
        </div>
        <div class="library-actions">
          <Button
            icon="pi pi-cog"
            title="Open Configuration"
            aria-label="Open Configuration"
            severity="secondary"
            outlined
            @click="emit('openConfiguration')"
          />
          <Button
            icon="pi pi-refresh"
            aria-label="Scan or rescan library"
            title="Scan for added or removed files, reusing cached metadata for unchanged files. This does not modify library files; use Rebuild index to reinspect everything."
            :disabled="busy || !libraryRoot"
            @click="scan()"
          />
          <Button
            icon="pi pi-sync"
            aria-label="Rebuild library index"
            severity="secondary"
            outlined
            title="Reinspect files without reusing the cached index. The current index is backed up first."
            :disabled="busy || !libraryRoot"
            @click="scan(true)"
          />
          <Button
            icon="pi pi-history"
            :aria-label="backupDate ? 'Restore library index backup' : 'No library index backup available'"
            severity="secondary"
            outlined
            :title="backupDate
              ? `Restore library index backup. Last saved: ${new Date(backupDate).toLocaleString()}`
              : 'No library index backup is available to restore.'"
            :disabled="busy || !backupDate"
            :loading="restoringBackup"
            @click="askRestoreBackup"
          />
          <Button
            icon="pi pi-clipboard"
            aria-label="Copy download counts for the Android app"
            severity="secondary"
            outlined
            title="Copy every novel's name, downloaded chapter count and site page name to the clipboard, ready to paste into the Android app (Update downloads from text)."
            :disabled="busy || !index"
            :loading="copyingSync"
            @click="copyDownloadCounts"
          />
          <Button
            icon="pi pi-wrench"
            aria-label="Check the library for broken chapters"
            :severity="showHealth ? 'primary' : 'secondary'"
            outlined
            title="Check the library for chapters that contain page code (advertisements, scripts), and repair them"
            :disabled="!index"
            @click="showHealth = !showHealth"
          />
          <Button
            icon="pi pi-table"
            aria-label="Record downloads in the tracker CSV"
            :severity="showTrackerSync ? 'primary' : 'secondary'"
            outlined
            title="Review and record the downloads the library can prove in the tracker CSV (Downloaded Through Chapter)"
            :disabled="busy || !index"
            @click="showTrackerSync = !showTrackerSync"
          />
        </div>
      </div>
      <p class="help-text library-note">
        Set or change the historical library root in Configuration. Scans are read-only; EPUB chapter lists are inspected, while AZW3 files are indexed by filename and file metadata only.
      </p>
      <div v-if="index" class="library-summary">
        <div><strong>{{ totalNovelCount.toLocaleString() }}</strong><span>visible novels</span></div>
        <div><strong>{{ index.fileCount.toLocaleString() }}</strong><span>indexed ebook files</span></div>
        <small>Last scan {{ new Date(index.scannedAt).toLocaleString() }} · {{ index.scanErrors.toLocaleString() }} issues</small>
      </div>
      <LibraryHealthPanel v-if="showHealth" />
      <TrackerSyncPanel v-if="showTrackerSync" @close="showTrackerSync = false" />
      <LibrarySyncFallback v-if="syncFallbackText" :text="syncFallbackText" />
      <p v-if="loadingIndex" class="help-text" role="status">Loading the saved library index…</p>
      <LibraryEmptyNotice v-else-if="!index && !busy" :backup-date="backupDate" :library-root="libraryRoot" />
    </section>

    <div v-if="index" class="library-browser">
      <LibraryNovelList
        v-model:search="search"
        v-model:multiple-files-only="multipleFilesOnly"
        :novels="novelSummaries"
        :total-count="totalNovelCount"
        :selected-key="selectedNovel"
        :searching="searchingNovels"
        :row-height="NOVEL_ROW_HEIGHT"
        :list-height="novelListHeight"
        @select="selectNovel"
        @lazy-load="loadNovelRows"
      />

      <section class="card library-files" aria-label="Files and coverage">
        <div class="library-list-heading">
          <div>
            <h3>{{ selectedGroup?.title || 'Source files' }}</h3>
            <p v-if="selectedGroup" class="chapter-toolbar-note">{{ selectedGroup.files.length.toLocaleString() }} indexed files</p>
          </div>
        </div>
        <div v-if="selectedGroup && loadingNovelFiles" class="help-text">Loading this novel's chapter and coverage details…</div>
        <VirtualScroller
          v-else-if="selectedGroup && totalFileListCount > 0"
          :items="fileListItems"
          :itemSize="FILE_ROW_HEIGHT"
          :lazy="true"
          class="library-file-list"
          :style="{ height: libraryFileListHeight }"
          aria-label="Novel files"
          @lazy-load="loadFileRows"
        >
          <template #item="{ item: file }">
            <button
              v-if="file"
              class="library-file-row"
              :class="{ active: selectedFileId === file.id }"
              :aria-current="selectedFileId === file.id ? 'true' : undefined"
              @click="selectFile(file)"
            >
              <span class="library-file-name">{{ file.filename }}</span>
              <span class="library-file-meta">{{ file.folderState }} · {{ file.format }} · {{ file.coverage }}</span>
            </button>
            <div v-else class="library-file-row library-file-row-placeholder" aria-hidden="true"></div>
          </template>
        </VirtualScroller>
        <p v-else-if="selectedGroup" class="empty-state">
          {{ searchingFiles ? 'Searching files…' : 'No matching files.' }}
        </p>
        <p v-else class="empty-state">Choose a novel to inspect its files.</p>

        <LibraryMergePanel
          v-if="selectedGroup"
          ref="mergePanel"
          v-model:merge-file-ids="mergeFileIds"
          :files="selectedFiles"
          :group-key="selectedNovel"
          :group-title="selectedGroup.title"
          :output-directory="outputDirectory"
          :busy="busy"
          @merging="merging = $event"
          @merged="(message) => { error = ''; success = message }"
          @failed="(message) => { success = ''; error = message }"
        />

        <LibraryCoverageWarnings v-if="selectedGroup" :warnings="selectedCoverageWarnings" @select-file="selectFile" />

        <LibraryFileDetail
          v-if="selectedFile"
          :file="selectedFile"
          :busy="busy"
          :repairing="repairing"
          :in-merge="mergeFileIds.includes(selectedFile.id)"
          @open="(reveal) => openFile(selectedFile!, reveal)"
          @repair="repairExistingEpub(selectedFile!.id)"
          @toggle-merge="mergePanel?.toggle(selectedFile!)"
          @save="saveCorrection"
          @failed="(message) => { success = ''; error = message }"
        />
      </section>
    </div>

    <Message v-if="error" :key="error" severity="error" closable class="feedback" @close="error = ''">{{ error }}</Message>
    <Message v-if="success" :key="success" severity="success" closable class="feedback" @close="success = ''">{{ success }}</Message>

    <ConfirmDialog
      :open="confirmRestore"
      title="Restore the library index backup?"
      message="The saved backup replaces the current index. The current index is kept as the new backup."
      confirm-label="Restore backup"
      @confirm="restoreBackup"
      @cancel="confirmRestore = false"
    />
    <LegacyMoveDialog :move="pendingMove" @decide="decideLegacyMove" />
  </section>
</template>
