import { onMounted, onUnmounted, ref, type Ref } from 'vue'
import type {
  DiscoveryQueueItemSummary,
  DiscoveryQueueSnapshot,
  DiscoveryQueueUpdate
} from '../../../shared/contracts'
import { toMessage } from '../../../shared/errors'

/**
 * Keeps the Queue page's job list in sync with the main process: one full
 * snapshot on mount, then revisioned deltas. A gap in the revisions triggers a
 * fresh snapshot, and updates that arrive early are held until it lands.
 */
export function useQueueSnapshot(
  cancelingDiscoveryId: Ref<string>,
  onError: (message: string) => void
) {
  const items = ref<DiscoveryQueueItemSummary[]>([])
  const loading = ref(true)
  let removeQueueListener: (() => void) | undefined
  let queueRevision = 0
  let queueSnapshotLoaded = false
  let queueSnapshotRequestActive = false
  const pendingQueueUpdates: DiscoveryQueueUpdate[] = []

  async function refreshQueue(): Promise<void> {
    if (queueSnapshotRequestActive) return
    queueSnapshotRequestActive = true
    loading.value = true
    try {
      applyQueueSnapshot(await window.novelTracker.getDiscoveryQueueSnapshot())
    } catch (reason) {
      onError(toMessage(reason))
    } finally {
      loading.value = false
      queueSnapshotRequestActive = false
      if (
        queueSnapshotLoaded &&
        pendingQueueUpdates.some((update) => update.revision > queueRevision + 1)
      ) {
        void refreshQueue()
      }
    }
  }

  function updateCancelingDiscovery(nextItems: DiscoveryQueueItemSummary[]): void {
    if (
      cancelingDiscoveryId.value &&
      !nextItems.some(
        (item) => item.id === cancelingDiscoveryId.value && item.status === 'discovering'
      )
    ) {
      cancelingDiscoveryId.value = ''
    }
  }

  function applyQueueSnapshot(snapshot: DiscoveryQueueSnapshot): void {
    if (snapshot.revision < queueRevision) return
    items.value = snapshot.items
    queueRevision = snapshot.revision
    queueSnapshotLoaded = true
    updateCancelingDiscovery(snapshot.items)
    const pending = pendingQueueUpdates
      .filter((update) => update.revision > queueRevision)
      .sort((left, right) => left.revision - right.revision)
    pendingQueueUpdates.length = 0
    for (const update of pending) {
      if (update.revision !== queueRevision + 1) {
        pendingQueueUpdates.push(update)
        void refreshQueue()
        return
      }
      applyQueueUpdateNow(update)
    }
  }

  function applyQueueUpdate(update: DiscoveryQueueUpdate): void {
    if (!queueSnapshotLoaded || update.revision > queueRevision + 1) {
      if (!pendingQueueUpdates.some((pending) => pending.revision === update.revision))
        pendingQueueUpdates.push(update)
      if (queueSnapshotLoaded) void refreshQueue()
      return
    }
    if (update.revision <= queueRevision) return
    applyQueueUpdateNow(update)
  }

  function applyQueueUpdateNow(update: DiscoveryQueueUpdate): void {
    const byId = new Map(items.value.map((item) => [item.id, item]))
    for (const id of update.removedIds) byId.delete(id)
    for (const item of update.upserted) byId.set(item.id, item)
    const orderedItems = update.order
      .map((id) => byId.get(id))
      .filter((item): item is DiscoveryQueueItemSummary => item !== undefined)
    if (orderedItems.length !== update.order.length) {
      pendingQueueUpdates.push(update)
      void refreshQueue()
      return
    }
    items.value = orderedItems
    queueRevision = update.revision
    updateCancelingDiscovery(orderedItems)
  }

  onMounted(() => {
    removeQueueListener = window.novelTracker.onDiscoveryQueueUpdate(applyQueueUpdate)
    void refreshQueue()
  })

  onUnmounted(() => {
    removeQueueListener?.()
  })

  return { items, loading, refreshQueue }
}
