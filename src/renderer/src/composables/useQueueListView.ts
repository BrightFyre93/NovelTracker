import { computed, ref, watch, type Ref } from 'vue'
import type {
  DiscoveryQueueItemSummary,
  DiscoveryQueueStatus
} from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'
import {
  ACTIVE_QUEUE_STATUSES,
  QUEUE_ITEMS_PER_PAGE,
  compareQueueItemsByTitle,
  compareQueuedItems,
  hasQueueableChapters,
  isQueueStatus,
  queueStatusOptions,
  type QueueStatusGroup
} from './queueStatus'

const queueViewPreferencesKey = 'novel-tracker.queue-view-preferences'

/**
 * What the Queue page shows and which jobs the user has picked: the status
 * filter, collapsed sections, per-section paging, multi-selection, and the
 * derived job lists the batch actions work from.
 */
export function useQueueListView(
  items: Ref<DiscoveryQueueItemSummary[]>,
  onError: (message: string) => void
) {
  const queuePageSizes = ref<Partial<Record<DiscoveryQueueStatus, number>>>({})
  const selectedQueueStatuses = ref<DiscoveryQueueStatus[]>([])
  const collapsedQueueStatuses = ref<DiscoveryQueueStatus[]>([])
  const selectedQueueItemIds = ref<string[]>([])

  const activeDownloadCount = computed(
    () => items.value.filter((item) => item.status === 'downloading').length
  )
  const failedDiscoveryCount = computed(
    () => items.value.filter((item) => item.status === 'failed' && !item.downloadOptions).length
  )
  const completedQueueCount = computed(
    () => items.value.filter((item) => item.status === 'completed').length
  )
  const hasActiveItems = computed(() =>
    items.value.some((item) => ACTIVE_QUEUE_STATUSES.includes(item.status))
  )
  const queuedItems = computed(() =>
    items.value
      .filter((item) => item.status === 'queued' && item.downloadOptions)
      .sort(compareQueuedItems)
  )
  const batchQueueableItems = computed(() =>
    items.value.filter((item) => {
      if (item.status === 'ready') return item.chapterSummary.selected > 0
      return (
        item.status === 'needs-review' &&
        item.chapterSummary.recommended > 0 &&
        !item.chapterSummary.hasUncertainArchiveChapters
      )
    })
  )
  const batchAcceptableItems = computed(() =>
    items.value.filter(
      (item) =>
        item.status === 'needs-review' && !item.chapterSummary.hasUncertainArchiveChapters
    )
  )
  const selectableQueueItems = computed(() =>
    items.value.filter((item) =>
      item.status === 'ready'
        ? item.chapterSummary.selected > 0
        : item.status === 'needs-review' &&
          hasQueueableChapters(item) &&
          !item.chapterSummary.hasUncertainArchiveChapters
    )
  )
  const filteredQueueItems = computed(() =>
    selectedQueueStatuses.value.length === 0
      ? items.value
      : items.value.filter((item) => selectedQueueStatuses.value.includes(item.status))
  )
  // Completed jobs that the current status filter shows (the Android export uses exactly these).
  const visibleCompletedItems = computed(() =>
    filteredQueueItems.value.filter((item) => item.status === 'completed')
  )
  const queueStatusCounts = computed(() => {
    const counts = new Map<DiscoveryQueueStatus, number>()
    for (const { value } of queueStatusOptions) {
      counts.set(value, items.value.filter((item) => item.status === value).length)
    }
    return counts
  })
  const queueGroups = computed<QueueStatusGroup[]>(() =>
    queueStatusOptions.flatMap(({ value, label }) => {
      const groupItems = filteredQueueItems.value
        .filter((item) => item.status === value)
        .sort(value === 'queued' ? compareQueuedItems : compareQueueItemsByTitle)
      return groupItems.length > 0 ? [{ status: value, label, items: groupItems }] : []
    })
  )
  const queueFilterSummary = computed(() =>
    selectedQueueStatuses.value.length === 0
      ? 'All statuses'
      : `${selectedQueueStatuses.value.length} selected`
  )
  const selectedQueueableItems = computed(() =>
    selectableQueueItems.value.filter((item) => selectedQueueItemIds.value.includes(item.id))
  )
  const allVisibleQueueSectionsCollapsed = computed(
    () =>
      queueGroups.value.length > 0 &&
      queueGroups.value.every((group) => isQueueSectionCollapsed(group.status))
  )
  const renderedQueueItemCount = computed(() =>
    queueGroups.value.reduce(
      (total, group) =>
        total +
        Math.min(group.items.length, queuePageSizes.value[group.status] ?? QUEUE_ITEMS_PER_PAGE),
      0
    )
  )

  function toggleQueueStatus(status: DiscoveryQueueStatus): void {
    selectedQueueStatuses.value = selectedQueueStatuses.value.includes(status)
      ? selectedQueueStatuses.value.filter((selected) => selected !== status)
      : [...selectedQueueStatuses.value, status]
  }

  function clearStatusFilter(): void {
    selectedQueueStatuses.value = []
  }

  function toggleQueueItemSelection(itemId: string): void {
    selectedQueueItemIds.value = selectedQueueItemIds.value.includes(itemId)
      ? selectedQueueItemIds.value.filter((id) => id !== itemId)
      : [...selectedQueueItemIds.value, itemId]
  }

  function clearQueueSelection(): void {
    selectedQueueItemIds.value = []
  }

  function isQueueItemSelectable(itemId: string): boolean {
    return selectableQueueItems.value.some((item) => item.id === itemId)
  }

  function selectVisibleQueueableItems(): void {
    const eligibleIds = filteredQueueItems.value
      .filter((item) => isQueueItemSelectable(item.id))
      .map((item) => item.id)
    selectedQueueItemIds.value = [...new Set([...selectedQueueItemIds.value, ...eligibleIds])]
  }

  function isQueueSectionCollapsed(status: DiscoveryQueueStatus): boolean {
    return collapsedQueueStatuses.value.includes(status)
  }

  function updateQueueSectionCollapse(status: DiscoveryQueueStatus, event: Event): void {
    if (!(event.currentTarget instanceof HTMLDetailsElement)) return
    const collapsed = !event.currentTarget.open
    collapsedQueueStatuses.value = collapsed
      ? [...new Set([...collapsedQueueStatuses.value, status])]
      : collapsedQueueStatuses.value.filter((candidate) => candidate !== status)
  }

  function toggleAllQueueSections(): void {
    const statuses = queueGroups.value.map((group) => group.status)
    if (allVisibleQueueSectionsCollapsed.value) {
      collapsedQueueStatuses.value = collapsedQueueStatuses.value.filter(
        (status) => !statuses.includes(status)
      )
    } else {
      collapsedQueueStatuses.value = [...new Set([...collapsedQueueStatuses.value, ...statuses])]
    }
  }

  function visibleQueueItems(group: QueueStatusGroup): DiscoveryQueueItemSummary[] {
    return group.items.slice(0, queuePageSizes.value[group.status] ?? QUEUE_ITEMS_PER_PAGE)
  }

  function showMoreQueueItems(status: DiscoveryQueueStatus, total: number): void {
    const current = queuePageSizes.value[status] ?? QUEUE_ITEMS_PER_PAGE
    queuePageSizes.value = {
      ...queuePageSizes.value,
      [status]: Math.min(current + QUEUE_ITEMS_PER_PAGE, total)
    }
  }

  function loadQueueViewPreferences(): void {
    try {
      const saved = localStorage.getItem(queueViewPreferencesKey)
      if (!saved) return
      const preferences = JSON.parse(saved) as {
        statuses?: unknown
        collapsedStatuses?: unknown
      }
      if (!Array.isArray(preferences.statuses)) {
        throw new Error('The saved Queue display settings have an invalid format.')
      }
      selectedQueueStatuses.value = [...new Set(preferences.statuses.filter(isQueueStatus))]
      collapsedQueueStatuses.value = Array.isArray(preferences.collapsedStatuses)
        ? [...new Set(preferences.collapsedStatuses.filter(isQueueStatus))]
        : []
    } catch (reason) {
      onError(`Queue display settings could not be loaded: ${toMessage(reason)}`)
    }
  }

  // Load before the save watcher exists, so loading never writes the settings back.
  loadQueueViewPreferences()

  watch(
    [selectedQueueStatuses, collapsedQueueStatuses],
    () => {
      try {
        localStorage.setItem(
          queueViewPreferencesKey,
          JSON.stringify({
            statuses: selectedQueueStatuses.value,
            collapsedStatuses: collapsedQueueStatuses.value
          })
        )
      } catch (reason) {
        onError(`Queue display settings could not be saved: ${toMessage(reason)}`)
      }
    },
    { deep: true, flush: 'sync' }
  )

  return {
    selectedQueueStatuses,
    selectedQueueItemIds,
    activeDownloadCount,
    failedDiscoveryCount,
    completedQueueCount,
    hasActiveItems,
    queuedItems,
    batchQueueableItems,
    batchAcceptableItems,
    filteredQueueItems,
    visibleCompletedItems,
    queueStatusCounts,
    queueGroups,
    queueFilterSummary,
    selectedQueueableItems,
    allVisibleQueueSectionsCollapsed,
    renderedQueueItemCount,
    toggleQueueStatus,
    clearStatusFilter,
    toggleQueueItemSelection,
    clearQueueSelection,
    isQueueItemSelectable,
    selectVisibleQueueableItems,
    isQueueSectionCollapsed,
    updateQueueSectionCollapse,
    toggleAllQueueSections,
    visibleQueueItems,
    showMoreQueueItems
  }
}
