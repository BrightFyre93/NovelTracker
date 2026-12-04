<script setup lang="ts">
import type { FailedQueueChapter } from '../../../shared/contracts'

defineProps<{
  loading: boolean
  chapters: FailedQueueChapter[]
}>()

function result(chapter: FailedQueueChapter): string {
  if (chapter.omitted) return `Omitted · HTTP ${chapter.httpStatus ?? 'unknown'}`
  return chapter.httpStatus ? `Failed · HTTP ${chapter.httpStatus}` : 'Failed'
}
</script>

<template>
  <div class="queue-failed-chapters">
    <p v-if="loading" class="queue-failed-note" role="status">Loading failed chapter details…</p>
    <p v-else-if="chapters.length === 0" class="queue-failed-note">No failed or omitted chapters remain.</p>
    <div
      v-else
      class="queue-failed-scroll"
      role="region"
      aria-label="Failed and omitted chapters"
      tabindex="0"
    >
      <table class="queue-failed-table">
        <thead class="queue-failed-head">
          <tr>
            <th scope="col">Chapter</th>
            <th scope="col">Result</th>
            <th scope="col">Reason</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(chapter, index) in chapters" :key="`${chapter.url}-${index}`">
            <td class="queue-failed-chapter" :title="`${chapter.title || `Chapter ${index + 1}`}\n${chapter.url}`">
              {{ chapter.title || `Chapter ${index + 1}` }}
            </td>
            <td class="queue-failed-result">{{ result(chapter) }}</td>
            <td class="queue-failed-reason" :title="chapter.error">{{ chapter.error }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.queue-failed-chapters {
  margin-top: 0.15rem;
  font-size: 0.8rem;
  line-height: 1.3;
}

.queue-failed-note {
  margin: 0;
  opacity: 0.75;
}

/* One line per chapter; the URL is in the tooltip. Long lists scroll instead of growing the row. */
.queue-failed-scroll {
  max-height: 9.5rem;
  overflow-y: auto;
}

.queue-failed-table {
  width: max-content;
  max-width: 100%;
  border-collapse: collapse;
}

.queue-failed-table th,
.queue-failed-table td {
  padding: 0.05rem 1rem 0.05rem 0;
  text-align: left;
  white-space: nowrap;
}

.queue-failed-head th {
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  opacity: 0.7;
}

.queue-failed-chapter,
.queue-failed-reason {
  max-width: 28rem;
  overflow: hidden;
  text-overflow: ellipsis;
}

.queue-failed-chapter {
  font-weight: 600;
}

.queue-failed-reason {
  opacity: 0.8;
}
</style>
