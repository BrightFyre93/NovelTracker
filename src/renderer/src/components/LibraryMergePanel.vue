<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import ProgressBar from 'primevue/progressbar'
import type { EpubMergeProgress, LibraryFileRecord } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'

const MAX_MERGE_FILES = 20

const props = defineProps<{
  /** The indexed files of the selected novel. */
  files: LibraryFileRecord[]
  /** Changes when another novel is selected, which clears the merge filename. */
  groupKey: string
  groupTitle: string
  outputDirectory: string
  busy: boolean
  mergeFileIds: string[]
}>()
const emit = defineEmits<{
  'update:mergeFileIds': [ids: string[]]
  merging: [active: boolean]
  merged: [message: string]
  failed: [message: string]
}>()

const merging = ref(false)
const mergeFilename = ref('')
const mergeProgress = ref<EpubMergeProgress | null>(null)
let removeMergeProgressListener: (() => void) | undefined

const mergeProgressSteps = [
  { label: 'Read, extract, and combine source chapters', end: 75 },
  { label: 'Build EPUB package', end: 94 },
  { label: 'Validate EPUB contents', end: 99 },
  { label: 'Write output file', end: 100 }
] as const

const selectedMergeFiles = computed(() =>
  props.files
    .filter((file) => file.format === 'EPUB' && props.mergeFileIds.includes(file.id))
    .sort((left, right) => {
      const leftStart = left.chapterNumbers[0] ?? left.filenameRange?.start ?? Number.MAX_SAFE_INTEGER
      const rightStart = right.chapterNumbers[0] ?? right.filenameRange?.start ?? Number.MAX_SAFE_INTEGER
      return leftStart - rightStart || left.filename.localeCompare(right.filename)
    })
)

watch(() => props.groupKey, () => {
  mergeFilename.value = ''
})

onMounted(() => {
  removeMergeProgressListener = window.novelTracker.onLibraryEpubMergeProgress((value) => {
    mergeProgress.value = value
  })
})
onUnmounted(() => removeMergeProgressListener?.())

function stepStatus(index: number): 'done' | 'active' | 'pending' | 'failed' {
  const progress = mergeProgress.value
  const step = mergeProgressSteps[index]
  if (!progress || !step) return 'pending'
  if (progress.stage === 'complete') return 'done'
  if (progress.stage === 'cancelled') return 'pending'
  const start = index === 0 ? 0 : mergeProgressSteps[index - 1]?.end ?? 0
  if (progress.stage === 'failed' && progress.percentage >= start && progress.percentage < step.end) {
    return 'failed'
  }
  if (progress.percentage >= step.end) return 'done'
  if (progress.percentage >= start) return 'active'
  return 'pending'
}

function coverageLabel(file: LibraryFileRecord): string {
  if (file.chapterNumbers.length > 0) {
    const first = file.chapterNumbers[0]
    const last = file.chapterNumbers[file.chapterNumbers.length - 1]
    return first === last ? `${first}` : `${first}-${last} (${file.chapterNumbers.length} found)`
  }
  if (file.filenameRange) return `${file.filenameRange.start}-${file.filenameRange.end} (filename only)`
  return 'Unknown'
}

/** Adds or removes one EPUB from the merge and proposes a file name. */
function toggle(file: LibraryFileRecord): void {
  if (file.format !== 'EPUB') return
  let ids: string[]
  if (props.mergeFileIds.includes(file.id)) {
    ids = props.mergeFileIds.filter((id) => id !== file.id)
  } else if (props.mergeFileIds.length < MAX_MERGE_FILES) {
    ids = [...props.mergeFileIds, file.id]
  } else {
    emit('failed', `Select no more than ${MAX_MERGE_FILES} EPUBs for one merge.`)
    return
  }
  emit('update:mergeFileIds', ids)
  const selected = props.files.filter((candidate) => ids.includes(candidate.id))
  if (selected.length === 0) {
    mergeFilename.value = ''
    return
  }
  const numbers = selected.flatMap((candidate) =>
    candidate.chapterNumbers.length > 0
      ? candidate.chapterNumbers
      : candidate.filenameRange
        ? [candidate.filenameRange.start, candidate.filenameRange.end]
        : []
  )
  const first = numbers.length ? numbers.reduce((minimum, number) => Math.min(minimum, number), Infinity) : ''
  const last = numbers.length ? numbers.reduce((maximum, number) => Math.max(maximum, number), -Infinity) : ''
  mergeFilename.value = `${props.groupTitle || 'Merged novel'} ${first}-${last}.epub`
}

async function mergeSelectedEpubs(): Promise<void> {
  if (props.mergeFileIds.length < 2) return
  merging.value = true
  emit('merging', true)
  mergeProgress.value = { stage: 'reading', percentage: 0, message: 'Starting EPUB merge…' }
  try {
    const result = await window.novelTracker.mergeLibraryEpubs([...props.mergeFileIds], mergeFilename.value)
    if (!result.ok) {
      if ('cancelled' in result) {
        mergeProgress.value = {
          stage: 'cancelled',
          percentage: mergeProgress.value?.percentage ?? 0,
          message: 'Merge cancelled. The existing output file was not changed.'
        }
        return
      }
      emit('failed', result.error)
      mergeProgress.value = {
        stage: 'failed',
        percentage: mergeProgress.value?.percentage ?? 0,
        message: 'Merge stopped before completion.'
      }
      return
    }
    const duplicates = result.value.duplicateChapterCount
      ? ` Removed ${result.value.duplicateChapterCount.toLocaleString()} duplicate chapter(s); the earlier-range copy was kept.`
      : ''
    const conflicts = result.value.conflictingChapterCount
      ? ` Kept ${result.value.conflictingChapterCount.toLocaleString()} conflicting chapter version(s) instead of dropping them: ${result.value.conflictingChapterTitles.slice(0, 8).join(', ')}${result.value.conflictingChapterCount > 8 ? ', …' : ''}.`
      : ''
    emit(
      'merged',
      `Created ${result.value.chapterCount.toLocaleString()} chapters at ${result.value.outputPath}.${duplicates}${conflicts}`
    )
    emit('update:mergeFileIds', [])
  } catch (reason) {
    emit('failed', toMessage(reason))
    mergeProgress.value = {
      stage: 'failed',
      percentage: mergeProgress.value?.percentage ?? 0,
      message: 'Merge stopped before completion.'
    }
  } finally {
    merging.value = false
    emit('merging', false)
  }
}

defineExpose({ toggle })
</script>

<template>
  <section class="library-merge-panel">
    <strong>Combine existing EPUBs offline</strong>
    <p class="help-text">
      Select at least two EPUBs. They are ordered by chapter range; duplicate chapter numbers are included once, preferring the lower-range file. No network requests are made.
    </p>
    <p class="file-evidence">{{ mergeFileIds.length }} of {{ MAX_MERGE_FILES }} EPUBs selected</p>
    <ul v-if="selectedMergeFiles.length" class="merge-source-list">
      <li v-for="file in selectedMergeFiles" :key="file.id">
        {{ file.filename }} · {{ coverageLabel(file) }}
      </li>
    </ul>
    <div class="merge-filename-row">
      <InputText v-model="mergeFilename" class="full-input" aria-label="Merged EPUB filename" placeholder="Combined EPUB filename" />
      <Button
        icon="pi pi-clone"
        title="Create merged EPUB"
        aria-label="Create merged EPUB"
        :loading="merging"
        :disabled="busy || mergeFileIds.length < 2 || !outputDirectory"
        @click="mergeSelectedEpubs"
      />
    </div>
    <div v-if="mergeProgress" class="merge-progress-panel" role="status" aria-live="polite">
      <div class="merge-progress-heading">
        <strong>{{
          mergeProgress.stage === 'complete'
            ? 'Merge complete'
            : mergeProgress.stage === 'cancelled'
              ? 'Merge cancelled'
              : mergeProgress.stage === 'failed'
                ? 'Merge stopped'
                : 'Merging EPUBs'
        }}</strong>
        <span>{{ Math.round(mergeProgress.percentage) }}%</span>
      </div>
      <ProgressBar :value="mergeProgress.percentage" :show-value="false" />
      <p class="merge-progress-message">{{ mergeProgress.message }}</p>
      <ol class="merge-progress-steps">
        <li v-for="(step, stepIndex) in mergeProgressSteps" :key="step.label" :class="`is-${stepStatus(stepIndex)}`">
          <i
            :class="{
              'pi pi-check-circle': stepStatus(stepIndex) === 'done',
              'pi pi-spin pi-spinner': stepStatus(stepIndex) === 'active' && merging,
              'pi pi-exclamation-circle': stepStatus(stepIndex) === 'failed',
              'pi pi-circle': stepStatus(stepIndex) === 'pending' || (stepStatus(stepIndex) === 'active' && !merging)
            }"
            aria-hidden="true"
          />
          <span>{{ step.label }}</span>
        </li>
      </ol>
    </div>
    <p v-if="!outputDirectory" class="help-text">Choose an EPUB output folder in Configuration before merging.</p>
  </section>
</template>
