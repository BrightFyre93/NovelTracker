<script setup lang="ts">
import type { DownloadHistoryEntry } from '../../../shared/contracts'

const RECENT_JOBS = 8

defineProps<{ history: DownloadHistoryEntry[] }>()
</script>

<template>
  <section v-if="history.length" class="card history-card" aria-label="Recent EPUB jobs">
    <div class="section-heading">
      <div>
        <p class="step-label">LOCAL JOB HISTORY</p>
        <h3>Recent EPUB jobs</h3>
      </div>
    </div>
    <div v-for="job in history.slice(0, RECENT_JOBS)" :key="job.id" class="history-row">
      <div class="history-summary">
        <strong>{{ job.title }}</strong>
        <span>{{ job.completedChapters }} / {{ job.selectedChapterCount }} chapters · {{ new Date(job.updatedAt).toLocaleString() }}</span>
      </div>
      <span class="history-status" :class="`status-${job.status}`">{{ job.status }}</span>
      <span v-if="job.error" class="history-error">{{ job.error }}</span>
      <span v-else-if="job.outputPaths?.length" class="history-error">
        {{ job.outputPaths.length > 1 ? `${job.outputPaths.length} EPUB volumes: ` : '' }}{{ job.outputPaths.map((output) => output.path).join(', ') }}
      </span>
      <span v-else-if="job.outputPath" class="history-error">{{ job.outputPath }}</span>
    </div>
  </section>
</template>
