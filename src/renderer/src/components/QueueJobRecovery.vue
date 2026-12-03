<script setup lang="ts">
import { computed, nextTick, ref, type ComponentPublicInstance } from 'vue'
import Button from 'primevue/button'
import type { DiscoveryQueueItemSummary, FailedQueueChapter } from '../../../shared/contracts'
import { packActionFor, queueChapterCounts } from '../composables/queueJobRecovery'
import ConfirmDialog from './ConfirmDialog.vue'
import { useQueueViewContext } from './queueViewContext'

const props = defineProps<{ item: DiscoveryQueueItemSummary }>()

const {
  downloadActionId,
  runDownloadAction,
  repackageOffline,
  saveAvailableChapters,
  loadMissingChapters
} = useQueueViewContext()

/** The most missing chapters the confirmation lists by name; the rest are counted. */
const MAX_LISTED_MISSING = 50

const counts = computed(() => queueChapterCounts(props.item))
const pack = computed(() => packActionFor(props.item))
const retryable = computed(
  () =>
    Boolean(props.item.downloadOptions) &&
    ['failed', 'partially-completed', 'cancelled', 'packaging-failed'].includes(props.item.status)
)
const retryLabel = computed(() => (counts.value.failed > 0 ? 'Retry failed chapters' : 'Retry download'))
const busy = computed(() => Boolean(downloadActionId.value))

/**
 * One quiet line instead of six numbers: the main figure first, then only the
 * counts that are not zero. Discovered is only mentioned when some chapters
 * were left out of the selection.
 */
const summary = computed(() => {
  const c = counts.value
  const parts = [`${c.downloaded.toLocaleString()} of ${c.selected.toLocaleString()} selected chapters downloaded`]
  if (c.failed > 0) parts.push(`${c.failed.toLocaleString()} failed`)
  if (c.omitted > 0) parts.push(`${c.omitted.toLocaleString()} omitted`)
  if (c.skipped > 0) {
    parts.push(`${c.skipped.toLocaleString()} skipped (${c.discovered.toLocaleString()} discovered)`)
  }
  return parts.join(' · ')
})

const confirmOpen = ref(false)
const loadingMissing = ref(false)
const missingChapters = ref<FailedQueueChapter[]>([])
const packButton = ref<ComponentPublicInstance | null>(null)

const missingTotal = computed(() => Math.max(0, counts.value.selected - counts.value.downloaded))
const listedMissing = computed(() => missingChapters.value.slice(0, MAX_LISTED_MISSING))
const unlistedMissing = computed(() => Math.max(0, missingChapters.value.length - MAX_LISTED_MISSING))
const neverFetched = computed(() => Math.max(0, missingTotal.value - missingChapters.value.length))
const confirmMessage = computed(
  () =>
    `${missingTotal.value.toLocaleString()} of ${counts.value.selected.toLocaleString()} selected chapters are not downloaded. ` +
    `The EPUB will contain only the ${counts.value.downloaded.toLocaleString()} available chapters. ` +
    'The missing chapters stay available to retry afterwards.'
)

function missingReason(chapter: FailedQueueChapter): string {
  if (chapter.omitted) return `Omitted under the HTTP 404 policy (HTTP ${chapter.httpStatus ?? 'unknown'})`
  return chapter.httpStatus ? `HTTP ${chapter.httpStatus} · ${chapter.error}` : chapter.error
}

async function runPack(): Promise<void> {
  const action = pack.value
  if (!action || action.kind === 'unavailable' || busy.value) return
  if (action.kind === 'repackage' || action.kind === 'retry-packaging') {
    await repackageOffline(props.item)
    return
  }
  loadingMissing.value = true
  try {
    const missing = await loadMissingChapters(props.item)
    if (missing === null) return
    missingChapters.value = missing
    confirmOpen.value = true
  } finally {
    loadingMissing.value = false
  }
}

async function cancelPartialPackage(): Promise<void> {
  confirmOpen.value = false
  // The Pack button was busy while the missing chapters loaded, so return focus to it explicitly.
  await nextTick()
  const element = packButton.value?.$el
  if (element instanceof HTMLButtonElement && !element.disabled) element.focus()
}

async function confirmPartialPackage(): Promise<void> {
  confirmOpen.value = false
  await saveAvailableChapters(props.item)
}
</script>

<template>
  <section class="queue-job-recovery" :aria-label="`Chapter status and packing for ${item.title}`">
    <p class="queue-job-summary">{{ summary }}</p>
    <div v-if="item.status === 'paused' || retryable || pack" class="queue-job-recovery-actions">
      <Button
        v-if="item.status === 'paused'"
        icon="pi pi-play"
        label="Resume"
        size="small"
        severity="secondary"
        text
        :title="`Resume the download for ${item.title}`"
        :loading="downloadActionId === item.id"
        :disabled="busy"
        @click="runDownloadAction(item, 'resume')"
      />
      <Button
        v-if="retryable"
        icon="pi pi-refresh"
        :label="retryLabel"
        size="small"
        severity="secondary"
        text
        :title="counts.failed > 0
          ? 'Fetch the failed chapters again; chapters already downloaded are kept'
          : 'Queue the job again; chapters already downloaded are kept'"
        :loading="downloadActionId === item.id"
        :disabled="busy"
        @click="runDownloadAction(item, 'retry')"
      />
      <Button
        v-if="pack"
        ref="packButton"
        icon="pi pi-box"
        :label="pack.label"
        size="small"
        severity="secondary"
        outlined
        :title="pack.kind === 'unavailable' ? pack.reason : 'Packing uses saved chapters only and makes no network requests'"
        :aria-describedby="pack.kind === 'unavailable' ? `pack-reason-${item.id}` : undefined"
        :loading="loadingMissing || (downloadActionId === item.id && pack.kind !== 'unavailable')"
        :disabled="pack.kind === 'unavailable' || busy || loadingMissing"
        @click="runPack"
      />
    </div>
    <p v-if="pack && pack.kind === 'unavailable'" :id="`pack-reason-${item.id}`" class="queue-job-pack-reason">
      {{ pack.reason }}
    </p>

    <ConfirmDialog
      :open="confirmOpen"
      title="Pack an incomplete EPUB?"
      :message="confirmMessage"
      confirm-label="Pack available chapters"
      confirm-severity="warning"
      @confirm="confirmPartialPackage"
      @cancel="cancelPartialPackage"
    >
      <ul
        v-if="listedMissing.length"
        class="queue-missing-list"
        tabindex="0"
        aria-label="Chapters missing from the incomplete EPUB"
      >
        <li v-for="(chapter, index) in listedMissing" :key="`${chapter.url}-${index}`">
          <strong>{{ chapter.title || chapter.url }}</strong>
          <span>{{ missingReason(chapter) }}</span>
        </li>
      </ul>
      <p v-if="unlistedMissing > 0" class="help-text">
        And {{ unlistedMissing.toLocaleString() }} more failed or omitted chapters.
      </p>
      <p v-if="neverFetched > 0" class="help-text">
        Plus {{ neverFetched.toLocaleString() }} selected chapters that have not been fetched yet.
      </p>
    </ConfirmDialog>
  </section>
</template>

<style scoped>
.queue-job-recovery {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin-top: 0.35rem;
}

.queue-job-summary,
.queue-job-pack-reason {
  margin: 0;
  font-size: 0.85rem;
  font-weight: 400;
  opacity: 0.75;
}

.queue-job-recovery-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.5rem;
}

.queue-missing-list {
  max-height: 14rem;
  margin: 0.75rem 0;
  padding: 0 0 0 1.25rem;
  overflow-y: auto;
}

.queue-missing-list li {
  display: flex;
  flex-direction: column;
  margin-bottom: 0.4rem;
}

.queue-missing-list span {
  font-size: 0.85rem;
  opacity: 0.8;
}
</style>
