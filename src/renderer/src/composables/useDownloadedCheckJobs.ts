import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { DiscoveryQueueItemSummary, DiscoveryQueueUpdate } from '../../../shared/contracts'
import {
  extractNovelNameFromUrl,
  normalizeNovelLookupName,
  normalizeNovelSourceUrl
} from '../../../shared/downloadedNovelLookup'
import { toMessage } from '../../../shared/errors'

function addToIndex(
  index: Map<string, DiscoveryQueueItemSummary[]>,
  keys: Array<string | null>,
  job: DiscoveryQueueItemSummary
): void {
  for (const key of new Set(keys)) {
    if (!key) continue
    const list = index.get(key) ?? []
    list.push(job)
    index.set(key, list)
  }
}

/**
 * The current queue jobs the check compares against, kept fresh while the page
 * is open, and indexed by source URL and by novel name.
 */
export function useDownloadedCheckJobs(onError: (message: string) => void) {
  const jobs = ref<DiscoveryQueueItemSummary[]>([])
  let jobRefreshTimer: ReturnType<typeof setTimeout> | undefined
  let removeQueueListener: (() => void) | undefined

  async function refreshJobs(): Promise<void> {
    try {
      jobs.value = (await window.novelTracker.getDiscoveryQueueSnapshot()).items
    } catch (reason) {
      onError(`The current jobs could not be loaded: ${toMessage(reason)}`)
    }
  }

  function handleQueueUpdate(update: DiscoveryQueueUpdate): void {
    const known = new Map(jobs.value.map((job) => [job.id, job.status]))
    const relevant =
      update.removedIds.length > 0 ||
      update.upserted.some((job) => known.get(job.id) !== job.status)
    if (!relevant) return
    if (jobRefreshTimer) clearTimeout(jobRefreshTimer)
    jobRefreshTimer = setTimeout(() => void refreshJobs(), 800)
  }

  // Cancelled jobs are ignored: the novel is not being downloaded.
  const activeJobs = computed(() => jobs.value.filter((job) => job.status !== 'cancelled'))

  const jobsByUrlKey = computed(() => {
    const index = new Map<string, DiscoveryQueueItemSummary[]>()
    for (const job of activeJobs.value) {
      addToIndex(index, [
        normalizeNovelSourceUrl(job.sourceUrl),
        normalizeNovelSourceUrl(job.downloadOptions?.sourceUrl ?? '')
      ], job)
    }
    return index
  })

  const jobsByNameKey = computed(() => {
    const index = new Map<string, DiscoveryQueueItemSummary[]>()
    for (const job of activeJobs.value) {
      addToIndex(index, [
        normalizeNovelLookupName(job.title) || null,
        normalizeNovelLookupName(extractNovelNameFromUrl(job.sourceUrl)) || null
      ], job)
    }
    return index
  })

  onMounted(() => {
    removeQueueListener = window.novelTracker.onDiscoveryQueueUpdate(handleQueueUpdate)
    void refreshJobs()
  })

  onUnmounted(() => {
    removeQueueListener?.()
    if (jobRefreshTimer) clearTimeout(jobRefreshTimer)
  })

  return { refreshJobs, jobsByUrlKey, jobsByNameKey }
}
