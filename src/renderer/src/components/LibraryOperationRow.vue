<script setup lang="ts">
import ProgressBar from 'primevue/progressbar'
import type { LibraryOperation } from '../../../shared/contracts'

defineProps<{
  operation: LibraryOperation
  /** Show the progress bar of a running operation (recent rows only). */
  showProgress: boolean
}>()

function label(operation: LibraryOperation): string {
  switch (operation.kind) {
    case 'merge-epubs':
      return 'Merge EPUBs'
    case 'repair-epub':
      return 'Check / repair EPUB'
    default:
      return 'Library operation'
  }
}

function fileNames(operation: LibraryOperation): string {
  return operation.inputFiles.map((path) => path.split(/[\\/]/).pop()).join(', ')
}
</script>

<template>
  <div class="operation-history-row">
    <div class="operation-history-summary">
      <strong>{{ label(operation) }}</strong>
      <span>{{ fileNames(operation) }}</span>
      <span>{{ operation.message }}</span>
      <span>{{ new Date(operation.updatedAt).toLocaleString() }}</span>
      <span v-if="operation.outputPath && operation.status === 'completed'">
        Output: {{ operation.outputPath }}
      </span>
      <details v-if="operation.error" class="operation-history-error">
        <summary>{{ operation.error.split(/\r?\n/, 1)[0] }}</summary>
        <pre>{{ operation.error }}</pre>
      </details>
    </div>
    <span class="history-status" :class="`status-${operation.status}`">{{ operation.status }}</span>
    <template v-if="showProgress && operation.status === 'running'">
      <ProgressBar
        v-if="operation.progress !== null"
        :value="operation.progress"
        :show-value="false"
        class="operation-history-progress"
      />
      <ProgressBar v-else mode="indeterminate" :show-value="false" class="operation-history-progress" />
    </template>
  </div>
</template>
