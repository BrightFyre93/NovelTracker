<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, ref } from 'vue'
import Button from 'primevue/button'
import Message from 'primevue/message'
import type { DiscoveryQueueItem } from '../../../shared/contracts'
import { QUEUE_ITEMS_PER_PAGE, hasQueueableChapters, queueStatusOptions } from '../composables/queueStatus'
import { useQueueAndroidSync } from '../composables/useQueueAndroidSync'
import { useQueueAnnouncements } from '../composables/useQueueAnnouncements'
import { useQueueBatchActions } from '../composables/useQueueBatchActions'
import { useQueueBusyState, type QueueFeedback } from '../composables/useQueueBusyState'
import { useQueueItemActions } from '../composables/useQueueItemActions'
import { useQueueItemDisplay } from '../composables/useQueueItemDisplay'
import { useQueueListView } from '../composables/useQueueListView'
import { useQueueSnapshot } from '../composables/useQueueSnapshot'
import QueueIntakeCard from './QueueIntakeCard.vue'
import QueueItemRow from './QueueItemRow.vue'
import { queueViewContextKey } from './queueViewContext'

const emit = defineEmits<{
  openItem: [item: DiscoveryQueueItem]
}>()

const error = ref('')
const notice = ref('')
const feedback: QueueFeedback = { error, notice }
function showError(message: string): void {
  error.value = message
}

const busy = useQueueBusyState()
const { items, loading, refreshQueue } = useQueueSnapshot(busy.cancelingDiscoveryId, showError)
const view = useQueueListView(items, showError)
const { announcement } = useQueueAnnouncements(items)
const display = useQueueItemDisplay(showError)
const sync = useQueueAndroidSync(view.visibleCompletedItems)
const itemActions = useQueueItemActions({
  feedback,
  busy,
  refreshQueue,
  clearParserModeDraft: display.clearParserModeDraft,
  sourceUrlForItem: display.sourceUrlForItem,
  openItem: (item) => emit('openItem', item)
})
const queueItemCount = computed(() => items.value.length)
const batchActions = useQueueBatchActions({
  feedback,
  busy,
  refreshQueue,
  outputDirectory: display.outputDirectory,
  queueItemCount,
  completedQueueCount: view.completedQueueCount,
  hasActiveItems: view.hasActiveItems,
  batchQueueableItems: view.batchQueueableItems,
  batchAcceptableItems: view.batchAcceptableItems,
  selectedQueueableItems: view.selectedQueueableItems,
  selectedQueueItemIds: view.selectedQueueItemIds
})

const queueStatusFilterElement = ref<HTMLDetailsElement | null>(null)

function closeQueueStatusFilterOnOutsideClick(event: PointerEvent): void {
  const filter = queueStatusFilterElement.value
  if (filter && event.target instanceof Node && !filter.contains(event.target)) {
    filter.open = false
  }
}

function closeQueueStatusFilterOnEscape(): void {
  const filter = queueStatusFilterElement.value
  if (!filter?.open) return
  filter.open = false
  filter.querySelector('summary')?.focus()
}

onMounted(() => {
  document.addEventListener('pointerdown', closeQueueStatusFilterOnOutsideClick)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', closeQueueStatusFilterOnOutsideClick)
})

provide(queueViewContextKey, {
  outputDirectory: display.outputDirectory,
  downloadActionId: busy.downloadActionId,
  refreshingId: busy.refreshingId,
  retryingId: busy.retryingId,
  removingId: busy.removingId,
  cancelingDiscoveryId: busy.cancelingDiscoveryId,
  browserOpeningId: busy.browserOpeningId,
  browserRetryingId: busy.browserRetryingId,
  browserReadyId: busy.browserReadyId,
  clearing: busy.clearing,
  batchQueueing: busy.batchQueueing,
  batchAccepting: busy.batchAccepting,
  selectedQueueItemIds: view.selectedQueueItemIds,
  expandedFailedChapterId: itemActions.expandedFailedChapterId,
  loadingFailedChapterId: itemActions.loadingFailedChapterId,
  failedChapterDetails: itemActions.failedChapterDetails,
  queuedItems: view.queuedItems,
  isQueueItemSelectable: view.isQueueItemSelectable,
  toggleQueueItemSelection: view.toggleQueueItemSelection,
  sourceHost: display.sourceHost,
  sourceUrlForItem: display.sourceUrlForItem,
  copySourceUrl: itemActions.copySourceUrl,
  effectiveRequestDelay: display.effectiveRequestDelay,
  chaptersRemaining: display.chaptersRemaining,
  estimatedTimeRemaining: display.estimatedTimeRemaining,
  parserModeForItem: display.parserModeForItem,
  isParserModeDirty: display.isParserModeDirty,
  updateParserModeDraft: display.updateParserModeDraft,
  hasQueueableChapters,
  toggleFailedChapterDetails: itemActions.toggleFailedChapterDetails,
  refreshItem: itemActions.refreshItem,
  retryItem: itemActions.retryItem,
  forceRetryItem: itemActions.forceRetryItem,
  openItemInBrowser: itemActions.openItemInBrowser,
  retryItemWithBrowser: itemActions.retryItemWithBrowser,
  cancelQueueDiscovery: itemActions.cancelQueueDiscovery,
  runDownloadAction: itemActions.runDownloadAction,
  recoverQueueItem: itemActions.recoverQueueItem,
  repackageOffline: itemActions.repackageOffline,
  saveAvailableChapters: itemActions.saveAvailableChapters,
  queueOneRecommendedEpub: batchActions.queueOneRecommendedEpub,
  openQueueItem: itemActions.openQueueItem,
  moveQueuedJob: itemActions.moveQueuedJob,
  acceptRecommendations: itemActions.acceptRecommendations,
  changeSourceUrl: itemActions.changeSourceUrl,
  loadMissingChapters: itemActions.loadMissingChapters,
  removeItem: itemActions.removeItem
})
</script>

<template>
  <div class="queue-announcer" role="status" aria-live="polite" aria-atomic="true">{{ announcement }}</div>
  <section class="intro">
    <p class="eyebrow">LIVE CHAPTER DISCOVERY</p>
    <h2>Build a persistent novel queue</h2>
    <p>Add tracker entries or paste multiple URLs, review suggested chapters, then add EPUB jobs. Jobs survive navigation or app restart.</p>
  </section>

  <QueueIntakeCard :feedback="feedback" @added="refreshQueue">
    <Message v-if="error" severity="error" :closable="false" class="feedback" role="alert">{{ error }}</Message>
    <Message v-if="notice" severity="success" :closable="false" class="feedback" role="status">{{ notice }}</Message>
  </QueueIntakeCard>

  <section class="card discovery-queue" aria-labelledby="discovery-queue-heading">
    <div class="section-heading">
      <div>
        <p class="step-label">LOCAL QUEUE</p>
        <h3 id="discovery-queue-heading">Discovery and EPUB jobs</h3>
      </div>
      <div class="queue-header-actions">
        <span class="queue-concurrency-summary" :title="`${view.activeDownloadCount.value} of ${display.maxDownloads.value} novels active`">
          <i class="pi pi-bolt" aria-hidden="true"></i>
          {{ view.activeDownloadCount.value }}/{{ display.maxDownloads.value }}
        </span>
        <Button
          icon="pi pi-bolt"
          size="small"
          text
          rounded
          :aria-label="`Queue all ${view.batchQueueableItems.value.length} ready items and safe suggestions`"
          :title="`Queue ${view.batchQueueableItems.value.length} ready items and review suggestions with certain archive coverage`"
          :loading="busy.batchQueueing.value"
          :disabled="!display.outputDirectory.value || view.batchQueueableItems.value.length === 0 || busy.batchQueueing.value || busy.batchAccepting.value || Boolean(busy.downloadActionId.value)"
          @click="batchActions.queueAllRecommendedEpubs"
        />
        <Button
          icon="pi pi-check"
          severity="secondary"
          text
          rounded
          :aria-label="`Accept all ${view.batchAcceptableItems.value.length} safe suggestions`"
          :title="`Accept ${view.batchAcceptableItems.value.length} safe suggestions`"
          size="small"
          :loading="busy.batchAccepting.value"
          :disabled="view.batchAcceptableItems.value.length === 0 || busy.batchAccepting.value || busy.batchQueueing.value || Boolean(busy.downloadActionId.value)"
          @click="batchActions.acceptSafeSuggestions"
        />
        <Button
          icon="pi pi-refresh"
          severity="secondary"
          text
          rounded
          size="small"
          aria-label="Reload saved queue"
          title="Reload saved queue"
          :loading="loading"
          @click="refreshQueue"
        />
        <Button
          icon="pi pi-check-circle"
          title="Clear completed queue items"
          aria-label="Clear completed queue items"
          severity="secondary"
          text
          size="small"
          :loading="busy.clearingCompleted.value"
          :disabled="view.completedQueueCount.value === 0 || busy.clearing.value || busy.clearingCompleted.value || busy.batchQueueing.value"
          @click="batchActions.clearCompletedQueueItems"
        />
        <Button
          icon="pi pi-clipboard"
          title="Copy the completed jobs shown (see the status filter) to the clipboard for the Android app: name, downloaded chapter count and site page name"
          aria-label="Copy the completed jobs shown for the Android app"
          severity="secondary"
          text
          size="small"
          :loading="sync.copyingSync.value"
          :disabled="view.visibleCompletedItems.value.length === 0 || sync.copyingSync.value"
          @click="sync.copyCompletedForAndroid"
        />
        <Button
          icon="pi pi-trash"
          severity="danger"
          text
          rounded
          size="small"
          aria-label="Clear queue"
          title="Clear queue"
          :loading="busy.clearing.value"
          :disabled="items.length === 0 || busy.clearing.value || busy.clearingCompleted.value || busy.batchQueueing.value || view.hasActiveItems.value"
          @click="batchActions.clearQueue"
        />
      </div>
    </div>
    <div class="queue-list-controls">
      <details ref="queueStatusFilterElement" class="queue-status-filter" @keydown.esc="closeQueueStatusFilterOnEscape">
        <summary>Filter status · {{ view.queueFilterSummary.value }}</summary>
        <div class="queue-status-options" role="group" aria-label="Filter queue by status">
          <label v-for="status in queueStatusOptions" :key="status.value" class="queue-status-option">
            <input
              type="checkbox"
              :checked="view.selectedQueueStatuses.value.includes(status.value)"
              @change="view.toggleQueueStatus(status.value)"
            />
            <span>{{ status.label }}</span>
            <small>{{ view.queueStatusCounts.value.get(status.value) ?? 0 }}</small>
          </label>
          <Button
            v-if="view.selectedQueueStatuses.value.length"
            icon="pi pi-times"
            title="Clear status filters"
            aria-label="Clear status filters"
            severity="secondary"
            text
            size="small"
            class="queue-status-clear"
            @click="view.clearStatusFilter"
          />
        </div>
      </details>
      <Button
        v-if="view.queueGroups.value.length"
        :icon="view.allVisibleQueueSectionsCollapsed.value ? 'pi pi-window-maximize' : 'pi pi-window-minimize'"
        :title="view.allVisibleQueueSectionsCollapsed.value ? 'Expand all queue sections' : 'Collapse all queue sections'"
        :aria-label="view.allVisibleQueueSectionsCollapsed.value ? 'Expand all queue sections' : 'Collapse all queue sections'"
        severity="secondary"
        text
        size="small"
        @click="view.toggleAllQueueSections"
      />
      <Button
        icon="pi pi-check-square"
        title="Select all eligible queue items"
        aria-label="Select all eligible queue items"
        severity="secondary"
        text
        size="small"
        :disabled="view.filteredQueueItems.value.every((item) => !view.isQueueItemSelectable(item.id))"
        @click="view.selectVisibleQueueableItems"
      />
      <Button
        icon="pi pi-bolt"
        :title="`Queue ${view.selectedQueueableItems.value.length} selected items`"
        :aria-label="`Queue ${view.selectedQueueableItems.value.length} selected items`"
        size="small"
        :disabled="!display.outputDirectory.value || !view.selectedQueueableItems.value.length || busy.batchQueueing.value || busy.batchAccepting.value || Boolean(busy.downloadActionId.value)"
        @click="batchActions.queueSelectedEpubs"
      />
      <Button
        v-if="view.failedDiscoveryCount.value > 0"
        icon="pi pi-refresh"
        severity="secondary"
        outlined
        size="small"
        title="Retry every failed chapter discovery; the discovery scheduler still limits simultaneous requests."
        :aria-label="`Retry all ${view.failedDiscoveryCount.value.toLocaleString()} failed scans`"
        :loading="busy.retryingAllDiscoveries.value"
        :disabled="busy.retryingAllDiscoveries.value || Boolean(busy.retryingId.value) || Boolean(busy.refreshingId.value) || Boolean(busy.removingId.value) || busy.clearing.value || busy.batchQueueing.value || busy.batchAccepting.value || Boolean(busy.downloadActionId.value)"
        @click="batchActions.retryAllFailedScans"
      />
      <Button
        v-if="view.selectedQueueItemIds.value.length"
        icon="pi pi-times"
        title="Clear queue selection"
        aria-label="Clear queue selection"
        severity="secondary"
        text
        size="small"
        @click="view.clearQueueSelection"
      />
      <span class="queue-visible-count">
        Showing {{ view.renderedQueueItemCount.value }} of {{ view.filteredQueueItems.value.length }} filtered · {{ items.length }} total
      </span>
    </div>
    <p v-if="!display.outputDirectory.value" class="help-text">Choose an EPUB output folder in Configuration to queue downloads.</p>
    <Message v-if="sync.syncMessage.value" :key="sync.syncMessage.value" severity="success" closable class="feedback" @close="sync.syncMessage.value = ''">{{ sync.syncMessage.value }}</Message>
    <Message v-if="sync.syncError.value" :key="sync.syncError.value" severity="error" closable class="feedback" @close="sync.syncError.value = ''">{{ sync.syncError.value }}</Message>
    <div v-if="sync.syncFallbackText.value" class="library-note">
      <label class="field-label" for="queue-download-sync-text">Download counts for the Android app</label>
      <textarea
        id="queue-download-sync-text"
        class="queue-url-input"
        rows="8"
        readonly
        :value="sync.syncFallbackText.value"
        @focus="sync.selectSyncText"
      />
      <p class="help-text">Select all, copy, then paste it in the Android app: ⋮ menu, then "Update downloads from text…".</p>
    </div>
    <p v-if="loading && items.length === 0" class="help-text" role="status">Loading saved queue…</p>
    <p v-else-if="items.length === 0" class="empty-state">No novels queued. Add a tracker selection or one or more URLs above.</p>
    <p v-else-if="view.filteredQueueItems.value.length === 0" class="empty-state">No jobs match the selected statuses.</p>
    <template v-else v-for="group in view.queueGroups.value" :key="group.status">
      <details
        class="queue-status-section"
        :open="!view.isQueueSectionCollapsed(group.status)"
        @toggle="view.updateQueueSectionCollapse(group.status, $event)"
      >
        <summary class="queue-status-group-heading">
          <span>{{ group.label }}</span>
          <small>{{ group.items.length }}</small>
        </summary>
        <QueueItemRow v-for="item in view.visibleQueueItems(group)" :key="item.id" :item="item" />
        <Button
          v-if="view.visibleQueueItems(group).length < group.items.length"
          icon="pi pi-chevron-down"
          :title="`Show ${Math.min(QUEUE_ITEMS_PER_PAGE, group.items.length - view.visibleQueueItems(group).length)} more queue items`"
          :aria-label="`Show ${Math.min(QUEUE_ITEMS_PER_PAGE, group.items.length - view.visibleQueueItems(group).length)} more queue items`"
          severity="secondary"
          text
          size="small"
          class="queue-show-more"
          @click="view.showMoreQueueItems(group.status, group.items.length)"
        />
      </details>
    </template>
  </section>
</template>

<style scoped>
/* Visually hidden, but read out by screen readers. */
.queue-announcer {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}
</style>
