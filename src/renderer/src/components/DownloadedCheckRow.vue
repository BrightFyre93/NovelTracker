<script setup lang="ts">
import Button from 'primevue/button'
import {
  displayName,
  hostOf,
  jobExplanation,
  libraryExplanation,
  pathSummary,
  statusClass,
  statusLabel,
  type ResultRow
} from '../composables/downloadedCheckModel'

defineProps<{
  row: ResultRow
  busy: boolean
}>()

const emit = defineEmits<{
  copyUrl: [url: string]
  remove: [key: string]
}>()
</script>

<template>
  <div class="queue-item">
    <div class="queue-item-summary">
      <div class="queue-item-heading">
        <strong :title="displayName(row)">{{ displayName(row) }}</strong>
        <span>{{ hostOf(row.entry.url) }}</span>
        <span class="queue-item-source-group">
          <span class="queue-item-source-url" :title="row.entry.url">{{ row.entry.url }}</span>
          <Button
            icon="pi pi-copy"
            severity="secondary"
            text
            rounded
            size="small"
            :aria-label="`Copy the URL for ${displayName(row)}`"
            title="Copy the URL"
            @click="emit('copyUrl', row.entry.url)"
          />
        </span>
      </div>
      <div class="queue-item-detail-grid">
        <div class="queue-item-detail-column">
          <span>{{ libraryExplanation(row) }}</span>
          <template v-for="(match, matchIndex) in row.entry.matches" :key="`${row.key}-${matchIndex}`">
            <span>{{ match.novelName }}<template v-if="match.sourceUrl"> · saved source: {{ match.sourceUrl }}</template></span>
            <span v-if="match.localPaths.length" :title="match.localPaths.join('\n')">{{ pathSummary(match.localPaths) }}</span>
          </template>
          <span v-if="row.entry.checkedAt">Checked {{ new Date(row.entry.checkedAt).toLocaleString() }}</span>
        </div>
        <div class="queue-item-detail-column">
          <span v-if="row.jobMatches.length === 0">No current job uses this novel.</span>
          <span v-for="match in row.jobMatches" :key="match.job.id" :title="match.job.sourceUrl">{{ jobExplanation(match) }}</span>
        </div>
      </div>
    </div>
    <span class="history-status" :class="statusClass(row)">{{ statusLabel(row) }}</span>
    <div class="queue-item-actions">
      <div class="queue-item-buttons">
        <Button
          icon="pi pi-times"
          severity="danger"
          text
          size="small"
          :aria-label="`Remove ${displayName(row)} from the results`"
          title="Remove from the results"
          :disabled="busy"
          @click="emit('remove', row.key)"
        />
      </div>
    </div>
  </div>
</template>
