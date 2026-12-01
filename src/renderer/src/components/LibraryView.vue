<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Message from 'primevue/message'
import VirtualScroller from 'primevue/virtualscroller'
import type { LibraryFileRecord, LibraryIndexOverview } from '../../../shared/contracts'
import { toMessage, unwrapResult } from '../../../shared/errors'
import { useLibraryBrowser } from '../composables/useLibraryBrowser'
import { useLibraryStore } from '../stores/library'
import ConfirmDialog from './ConfirmDialog.vue'
import LegacyMoveDialog from './LegacyMoveDialog.vue'
import LibraryCoverageWarnings from './LibraryCoverageWarnings.vue'
import LibraryFileDetail from './LibraryFileDetail.vue'
import LibraryHealthPanel from './LibraryHealthPanel.vue'
import LibraryMergePanel from './LibraryMergePanel.vue'

type PossibleMove = NonNullable<LibraryIndexOverview['possibleMoves']>[number]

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
const backupDate = ref<string | null>(null)
const restoringBackup = ref(false)
const merging = ref(false)
const repairing = ref(false)
const mergeFileIds = ref<string[]>([])
const mergePanel = ref<InstanceType<typeof LibraryMergePanel> | null>(null)
const error = ref('')
const success = ref('')
const copyingSync = ref(false)
const showHealth = ref(false)
const syncFallbackText = ref('')
const confirmRestore = ref(false)
const pendingMove = ref<PossibleMove | null>(null)
let resolvePendingMove: ((choice: number | null) => void) | null = null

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
})

onUnmounted(() => {
  removeProgressListener?.()
})

/** Asks which older file's correction belongs to a moved file (null: none). */
function askLegacyMove(move: PossibleMove): Promise<number | null> {
  pendingMove.value = move
  return new Promise((resolve) => {
    resolvePendingMove = resolve
  })
}

function decideLegacyMove(choice: number | null): void {
  const resolve = resolvePendingMove
  resolvePendingMove = null
  pendingMove.value = null
  resolve?.(choice)
}

async function scan(forceRebuild = false): Promise<void> {
  error.value = ''
  success.value = ''
  libraryState.progress = null
  libraryState.cancelError = ''
  libraryState.cancelling = false
  libraryState.scanning = true
  let overview: LibraryIndexOverview | null = null
  try {
    const result = await window.novelTracker.scanLibrary(forceRebuild)
    if (!result.ok) {
      error.value = result.error
      return
    }
    overview = result.value
    index.value = overview
    backupDate.value = await window.novelTracker.getLibraryIndexBackupDate()
  } catch (reason) {
    error.value = toMessage(reason)
    return
  } finally {
    libraryState.scanning = false
    libraryState.cancelling = false
    libraryState.progress = null
    libraryState.cancelError = ''
  }
  if (!overview) return

  try {
    // The scan dialog is closed now, so the app can answer questions again.
    let transferredCorrections = 0
    let unresolvedMoves = 0
    for (const move of overview.possibleMoves ?? []) {
      const choice = await askLegacyMove(move)
      const candidate = choice === null ? undefined : move.candidates[choice]
      if (!candidate) {
        unresolvedMoves += 1
        continue
      }
      const correctionResult = await window.novelTracker.correctLibraryFile(move.newFileId, candidate.correction)
      if (!correctionResult.ok) {
        error.value = correctionResult.error
        unresolvedMoves += 1
        continue
      }
      transferredCorrections += 1
      index.value = correctionResult.value.index
    }
    clearSelectedNovel()
    await refreshNovelSummaries()
    selectFirstNovel()
    const cacheSummary = overview.scanSummary
    const cacheMessage = cacheSummary
      ? ` Reused metadata for ${cacheSummary.reusedFiles.toLocaleString()} files; inspected ${cacheSummary.inspectedFiles.toLocaleString()}.`
      : ''
    const errorMessage = overview.scanErrors
      ? ` ${overview.scanErrors.toLocaleString()} files need attention.`
      : ''
    const moveMessage = [
      transferredCorrections
        ? ` Transferred ${transferredCorrections} confirmed legacy correction${transferredCorrections === 1 ? '' : 's'}.`
        : '',
      unresolvedMoves
        ? ` ${unresolvedMoves} possible legacy move${unresolvedMoves === 1 ? '' : 's'} left unchanged.`
        : ''
    ].join('')
    success.value = `${forceRebuild ? 'Rebuilt' : 'Indexed'} ${overview.fileCount.toLocaleString()} files.${cacheMessage}${errorMessage}${moveMessage}`
  } catch (reason) {
    error.value = toMessage(reason)
  }
}

function askRestoreBackup(): void {
  if (backupDate.value && !restoringBackup.value) confirmRestore.value = true
}

async function restoreBackup(): Promise<void> {
  confirmRestore.value = false
  if (!backupDate.value || restoringBackup.value) return
  error.value = ''
  success.value = ''
  restoringBackup.value = true
  try {
    const result = await window.novelTracker.restoreLibraryIndexBackup()
    if (!result.ok) {
      error.value = result.error
      return
    }
    index.value = result.value
    libraryRoot.value = result.value.libraryRoot
    clearSelectedNovel()
    await refreshNovelSummaries()
    selectFirstNovel()
    backupDate.value = await window.novelTracker.getLibraryIndexBackupDate()
    success.value = 'Library index backup restored.'
  } catch (reason) {
    error.value = toMessage(reason)
  } finally {
    restoringBackup.value = false
  }
}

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
      <div v-if="syncFallbackText" class="library-note">
        <label class="field-label" for="download-sync-text">Download counts for the Android app</label>
        <textarea
          id="download-sync-text"
          class="queue-url-input"
          rows="8"
          readonly
          :value="syncFallbackText"
          @focus="selectSyncText"
        />
        <p class="help-text">Select all, copy, then paste it in the Android app: ⋮ menu, then "Update downloads from text…".</p>
      </div>
      <Message v-if="!index && !busy" severity="info" :closable="false" class="feedback">
        {{ backupDate
          ? 'No current index is loaded. Restore the saved backup or rebuild the index from the configured library root.'
          : libraryRoot
            ? 'Your library root is configured. Scan it to build the index; the scan will not move or modify files.'
            : 'Go to Configuration and set a historical library root, then scan it here. The scan will not move or modify files.' }}
      </Message>
    </section>

    <div v-if="index" class="library-browser">
      <section class="card library-novels" aria-label="Indexed novels">
        <div class="library-list-heading">
          <h3>Novels</h3>
          <InputText v-model="search" class="library-search" placeholder="Search title or file" aria-label="Search novels by title or file" />
        </div>
        <label class="library-multi-file-filter">
          <input v-model="multipleFilesOnly" type="checkbox" />
          <span>Show novels with more than one file</span>
        </label>
        <VirtualScroller
          v-if="totalNovelCount > 0"
          :items="novelSummaries"
          :itemSize="NOVEL_ROW_HEIGHT"
          :lazy="true"
          class="novel-list"
          :style="{ height: novelListHeight }"
          aria-label="Indexed novels"
          @lazy-load="loadNovelRows"
        >
          <template #item="{ item: novel }">
            <button
              v-if="novel"
              class="novel-choice"
              :class="{ active: selectedNovel === novel.key }"
              @click="selectNovel(novel)"
            >
              <span class="novel-choice-title">{{ novel.title }}</span>
              <span class="novel-choice-count">
                {{ novel.files.length }} files
                <template v-if="novel.stateCounts.Completed"> · Completed {{ novel.stateCounts.Completed }}</template>
                <template v-if="novel.stateCounts.Sent"> · Sent {{ novel.stateCounts.Sent }}</template>
                <template v-if="novel.stateCounts.Downloaded"> · Downloaded {{ novel.stateCounts.Downloaded }}</template>
                <template v-if="novel.stateCounts.Old"> · Old {{ novel.stateCounts.Old }}</template>
                <template v-if="novel.stateCounts['Old Completed']"> · Old Completed {{ novel.stateCounts['Old Completed'] }}</template>
              </span>
              <span
                v-if="novel.coverage.duplicateNumberCount || novel.coverage.gapCount || novel.coverage.unverifiedCount || novel.coverage.rangeMismatchCount"
                class="novel-coverage-summary"
              >
                <template v-if="novel.coverage.gapCount">{{ novel.coverage.gapCount }} possible gaps</template>
                <template v-if="novel.coverage.duplicateNumberCount">
                  <template v-if="novel.coverage.gapCount"> · </template>
                  {{ novel.coverage.duplicateNumberCount }} duplicate chapter numbers
                </template>
                <template v-if="novel.coverage.unverifiedCount">
                  <template v-if="novel.coverage.gapCount || novel.coverage.duplicateNumberCount"> · </template>
                  {{ novel.coverage.unverifiedCount }} files need review
                </template>
                <template v-if="novel.coverage.rangeMismatchCount">
                  <template v-if="novel.coverage.gapCount || novel.coverage.duplicateNumberCount || novel.coverage.unverifiedCount"> · </template>
                  {{ novel.coverage.rangeMismatchCount }} range mismatch{{ novel.coverage.rangeMismatchCount === 1 ? '' : 'es' }}
                </template>
              </span>
            </button>
            <div v-else class="novel-choice novel-choice-placeholder" aria-hidden="true"></div>
          </template>
        </VirtualScroller>
        <p v-else class="empty-state">
          {{ searchingNovels ? 'Searching…' : 'No matching novels.' }}
        </p>
      </section>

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
