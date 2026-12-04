<script setup lang="ts">
import { computed, nextTick, ref, type ComponentPublicInstance } from 'vue'
import Button from 'primevue/button'
import type { DiscoveryQueueItemSummary, FailedQueueChapter } from '../../../shared/contracts'
import { packActionFor, queueChapterCounts } from '../composables/queueJobRecovery'
import ConfirmDialog from './ConfirmDialog.vue'
import { useQueueViewContext } from './queueViewContext'

const props = defineProps<{ item: DiscoveryQueueItemSummary }>()

const { downloadActionId, repackageOffline, saveAvailableChapters, loadMissingChapters } =
  useQueueViewContext()

/** The most missing chapters the confirmation lists by name; the rest are counted. */
const MAX_LISTED_MISSING = 50

const counts = computed(() => queueChapterCounts(props.item))
// Shown only when there is something to pack; while chapters are still being fetched there is no button.
const pack = computed(() => {
  const action = packActionFor(props.item)
  return action && action.kind !== 'unavailable' ? action : null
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
  if (!action || downloadActionId.value) return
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
  // The button was busy while the missing chapters loaded, so return focus to it explicitly.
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
  <Button
    v-if="pack"
    ref="packButton"
    icon="pi pi-box"
    size="small"
    :severity="pack.kind === 'package-partial' || pack.kind === 'retry-packaging' ? 'warning' : 'secondary'"
    outlined
    :title="`${pack.label} \u2014 uses saved chapters only, no network requests`"
    :aria-label="`${pack.label} for ${item.title}`"
    :loading="loadingMissing || downloadActionId === item.id"
    :disabled="Boolean(downloadActionId) || loadingMissing"
    @click="runPack"
  />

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
</template>

<style scoped>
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
