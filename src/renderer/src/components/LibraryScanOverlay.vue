<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import Button from 'primevue/button'
import Message from 'primevue/message'
import ProgressBar from 'primevue/progressbar'
import { toMessage } from '../../../shared/errors'
import { useLibraryStore } from '../stores/library'

const libraryState = useLibraryStore()
const { cancelling, progress, cancelError } = storeToRefs(libraryState)

const progressValue = computed(() =>
  progress.value && progress.value.total > 0
    ? Math.round((progress.value.current / progress.value.total) * 100)
    : 0
)

const countLabel = computed(() => {
  const current = progress.value
  if (!current) return 'Preparing the scan…'
  if (current.stage === 'scan') {
    return `${current.discoveredFiles.toLocaleString()} files found · indexing will begin after discovery`
  }
  if (current.totalFiles === 0) return 'No supported files found'
  return `${current.indexedFiles.toLocaleString()} of ${current.totalFiles.toLocaleString()} indexed · ${current.discoveredFiles.toLocaleString()} found`
})

async function cancelScan(): Promise<void> {
  if (libraryState.cancelling || libraryState.progress?.stage === 'save') return
  libraryState.cancelling = true
  libraryState.cancelError = ''
  try {
    await window.novelTracker.cancelLibraryScan()
  } catch (error) {
    libraryState.cancelError = toMessage(error)
    libraryState.cancelling = false
  }
}
</script>

<template>
  <div
    class="scan-overlay"
    role="dialog"
    aria-modal="true"
    aria-labelledby="scan-dialog-title"
    aria-live="polite"
  >
    <section class="scan-dialog">
      <span class="scan-spinner" aria-hidden="true"></span>
      <p class="eyebrow">LIBRARY INDEX</p>
      <h2 id="scan-dialog-title">Indexing your library</h2>
      <p class="scan-message">
        {{ cancelling ? 'Cancelling scan…' : progress?.message ?? 'Preparing the scan…' }}
      </p>
      <ProgressBar v-if="!progress || progress.stage === 'scan'" mode="indeterminate" :show-value="false" />
      <ProgressBar v-else :value="progressValue" :show-value="false" />
      <p class="scan-count">{{ countLabel }}</p>
      <Message v-if="cancelError" severity="error" :closable="false">{{ cancelError }}</Message>
      <Button
        icon="pi pi-times"
        :title="progress?.stage === 'save' ? 'Saving index' : 'Cancel scan'"
        :aria-label="progress?.stage === 'save' ? 'Saving index' : 'Cancel scan'"
        severity="secondary"
        outlined
        :disabled="cancelling || progress?.stage === 'save'"
        @click="cancelScan"
      />
      <p class="help-text">The app is locked while the index is updated. Keep this window open.</p>
    </section>
  </div>
</template>
