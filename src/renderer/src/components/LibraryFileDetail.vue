<script setup lang="ts">
import { ref, watch } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Message from 'primevue/message'
import type { LibraryFileRecord } from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'

const props = defineProps<{
  file: LibraryFileRecord
  busy: boolean
  repairing: boolean
  inMerge: boolean
}>()
const emit = defineEmits<{
  open: [reveal: boolean]
  repair: []
  toggleMerge: []
  save: [correction: { novelTitle?: string; chapterNumbers?: number[] }]
  failed: [message: string]
}>()

const correctedTitle = ref('')
const correctedCoverage = ref('')

// A newly selected file starts with its own title and no chapter override.
watch(
  () => props.file.id,
  () => {
    correctedTitle.value = props.file.novelTitle
    correctedCoverage.value = ''
  },
  { immediate: true }
)

function parseCoverage(value: string): number[] | undefined {
  const input = value.trim()
  if (!input) return undefined
  if (/^none$/i.test(input)) return []

  const numbers = new Set<number>()
  for (const part of input.split(',')) {
    const token = part.trim()
    const range = token.match(/^(\d+)\s*-\s*(\d+)$/)
    if (range) {
      const start = Number(range[1])
      const end = Number(range[2])
      if (end < start || end - start > 10_000) {
        throw new Error('Enter chapter ranges in ascending order with at most 10,001 chapters.')
      }
      for (let chapter = start; chapter <= end; chapter += 1) numbers.add(chapter)
      continue
    }
    if (!/^\d+$/.test(token)) {
      throw new Error('Use comma-separated chapter numbers or ranges, such as 1-50, 52, 54.')
    }
    numbers.add(Number(token))
  }
  if (numbers.size > 10_000) throw new Error('Enter no more than 10,000 chapter numbers.')
  return [...numbers].sort((left, right) => left - right)
}

function save(): void {
  try {
    emit('save', {
      novelTitle: correctedTitle.value.trim() || undefined,
      chapterNumbers: parseCoverage(correctedCoverage.value)
    })
  } catch (reason) {
    emit('failed', toMessage(reason))
  }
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
</script>

<template>
  <div class="library-file-detail">
    <div class="file-detail-heading">
      <div>
        <span class="field-label">{{ file.folderState }} · {{ file.format }}</span>
        <strong>{{ file.relativePath }}</strong>
      </div>
      <div class="toolbar-actions">
        <Button
          icon="pi pi-external-link"
          title="Open file"
          aria-label="Open file"
          severity="secondary"
          text
          size="small"
          @click="emit('open', false)"
        />
        <Button
          icon="pi pi-folder-open"
          title="Show in folder"
          aria-label="Show in folder"
          severity="secondary"
          text
          size="small"
          @click="emit('open', true)"
        />
        <Button
          v-if="file.format === 'EPUB'"
          icon="pi pi-wrench"
          title="Check or repair EPUB"
          aria-label="Check or repair EPUB"
          severity="secondary"
          text
          size="small"
          :loading="repairing"
          :disabled="busy"
          @click="emit('repair')"
        />
        <Button
          v-if="file.format === 'EPUB'"
          :icon="inMerge ? 'pi pi-minus-circle' : 'pi pi-plus-circle'"
          :title="inMerge ? 'Remove from merge' : 'Add to merge'"
          :aria-label="inMerge ? 'Remove from merge' : 'Add to merge'"
          severity="secondary"
          text
          size="small"
          :disabled="busy"
          @click="emit('toggleMerge')"
        />
      </div>
    </div>
    <p class="file-evidence">
      {{ (file.size / 1024 / 1024).toFixed(1) }} MB
      · {{ coverageLabel(file) }} · {{ file.coverageConfidence }} evidence
    </p>
    <p v-if="file.chapterTitles.length" class="file-evidence">
      {{ file.chapterTitles.slice(0, 5).join(' · ') }}<span v-if="file.chapterTitles.length > 5"> …</span>
    </p>
    <Message v-if="file.inspectionError" severity="warn" :closable="false">
      {{ file.inspectionError }}
    </Message>
    <div class="correction-grid" :class="{ 'azw3-correction-grid': file.format === 'AZW3' }">
      <div v-if="file.format === 'EPUB'">
        <label class="field-label" for="corrected-novel-title">Match to novel</label>
        <InputText id="corrected-novel-title" v-model="correctedTitle" class="full-input" maxlength="300" />
      </div>
      <div>
        <label class="field-label" for="corrected-coverage">Override chapters (optional)</label>
        <InputText
          id="corrected-coverage"
          v-model="correctedCoverage"
          class="full-input"
          placeholder="e.g. 1-50, 52, 54 (or none)"
        />
      </div>
    </div>
    <Button
      icon="pi pi-save"
      title="Save correction"
      aria-label="Save correction"
      severity="secondary"
      outlined
      size="small"
      :disabled="busy"
      @click="save"
    />
  </div>
</template>
