<script setup lang="ts">
import Button from 'primevue/button'
import type { DiscoveryQueueItemSummary } from '../../../shared/contracts'
import { queueChapterCounts } from '../composables/queueJobRecovery'
import { useQueueViewContext } from './queueViewContext'
import QueuePackAction from './QueuePackAction.vue'

defineProps<{ item: DiscoveryQueueItemSummary }>()

const {
  outputDirectory,
  downloadActionId,
  refreshingId,
  retryingId,
  removingId,
  cancelingDiscoveryId,
  browserOpeningId,
  browserRetryingId,
  browserReadyId,
  clearing,
  batchQueueing,
  batchAccepting,
  expandedFailedChapterId,
  toggleFailedChapterDetails,
  queuedItems,
  hasQueueableChapters,
  refreshItem,
  retryItem,
  forceRetryItem,
  openItemInBrowser,
  retryItemWithBrowser,
  cancelQueueDiscovery,
  runDownloadAction,
  recoverQueueItem,
  queueOneRecommendedEpub,
  openQueueItem,
  moveQueuedJob,
  acceptRecommendations,
  removeItem
} = useQueueViewContext()

function retryLabel(item: DiscoveryQueueItemSummary): string {
  return queueChapterCounts(item).failed > 0 ? 'Retry failed chapters' : 'Retry download'
}
</script>

<template>
  <div class="queue-item-actions">
    <div class="queue-item-buttons">
      <Button
        v-if="item.status === 'needs-review' || item.status === 'ready'"
        icon="pi pi-bolt"
        title="Queue EPUB"
        :aria-label="`Queue EPUB for ${item.title}`"
        size="small"
        :loading="downloadActionId === item.id"
        :disabled="!outputDirectory || Boolean(downloadActionId) || batchQueueing || batchAccepting || !hasQueueableChapters(item)"
        @click="queueOneRecommendedEpub(item)"
      />
      <Button
        v-if="item.status === 'needs-review'"
        icon="pi pi-check"
        title="Accept suggestions"
        :aria-label="`Accept chapter suggestions for ${item.title}`"
        size="small"
        severity="secondary"
        outlined
        :disabled="Boolean(downloadActionId) || batchQueueing"
        @click="acceptRecommendations(item)"
      />
      <Button
        v-if="item.status === 'needs-review' || item.status === 'ready'"
        icon="pi pi-eye"
        title="Review chapters"
        :aria-label="`Review chapters for ${item.title}`"
        size="small"
        severity="secondary"
        outlined
        :disabled="Boolean(downloadActionId) || batchQueueing"
        @click="openQueueItem(item)"
      />
      <Button
        v-if="item.status === 'needs-review' || item.status === 'ready'"
        icon="pi pi-refresh"
        title="Refresh discovery"
        :aria-label="`Refresh discovery for ${item.title}`"
        size="small"
        severity="secondary"
        text
        :loading="refreshingId === item.id"
        :disabled="Boolean(refreshingId) || Boolean(retryingId) || Boolean(removingId) || clearing || batchQueueing || Boolean(downloadActionId)"
        @click="refreshItem(item)"
      />
      <Button
        v-else-if="['failed', 'cancelled'].includes(item.status) && !item.downloadOptions"
        icon="pi pi-refresh"
        title="Retry scan"
        :aria-label="`Retry chapter scan for ${item.title}`"
        size="small"
        severity="secondary"
        outlined
        :loading="retryingId === item.id"
        :disabled="Boolean(retryingId) || Boolean(refreshingId) || Boolean(removingId) || Boolean(cancelingDiscoveryId) || clearing || batchQueueing || Boolean(downloadActionId)"
        @click="retryItem(item)"
      />
      <Button
        v-if="item.status === 'discovering' && !item.downloadOptions"
        icon="pi pi-refresh"
        title="Force retry discovery"
        :aria-label="`Force retry discovery for ${item.title}`"
        size="small"
        severity="secondary"
        outlined
        :loading="retryingId === item.id"
        :disabled="Boolean(retryingId) || Boolean(refreshingId) || Boolean(removingId) || Boolean(cancelingDiscoveryId) || clearing || batchQueueing || Boolean(downloadActionId)"
        @click="forceRetryItem(item)"
      />
      <template v-if="['failed', 'cancelled'].includes(item.status) && !item.downloadOptions">
        <Button
          icon="pi pi-external-link"
          size="small"
          severity="secondary"
          text
          class="queue-item-browser-action"
          title="Open verification browser"
          :aria-label="`Open verification browser for ${item.title}`"
          :loading="browserOpeningId === item.id"
          :disabled="Boolean(browserOpeningId) || Boolean(browserRetryingId) || Boolean(retryingId) || Boolean(downloadActionId)"
          @click="openItemInBrowser(item)"
        />
        <Button
          icon="pi pi-globe"
          title="Retry using browser"
          :aria-label="`Retry ${item.title} using browser`"
          size="small"
          severity="secondary"
          outlined
          :loading="browserRetryingId === item.id"
          :disabled="browserReadyId !== item.id || Boolean(browserRetryingId) || Boolean(browserOpeningId) || Boolean(retryingId) || Boolean(downloadActionId)"
          @click="retryItemWithBrowser(item)"
        />
      </template>
      <Button
        v-if="item.status === 'discovering'"
        icon="pi pi-times"
        title="Cancel discovery"
        :aria-label="`Cancel discovery for ${item.title}`"
        size="small"
        severity="danger"
        text
        :loading="cancelingDiscoveryId === item.id"
        :disabled="Boolean(cancelingDiscoveryId) || Boolean(retryingId) || Boolean(refreshingId) || Boolean(removingId) || clearing || batchQueueing || Boolean(downloadActionId)"
        @click="cancelQueueDiscovery(item)"
      />
      <Button
        v-if="item.status === 'failed' && item.recoveryReason === 'missing-history'"
        icon="pi pi-refresh"
        title="Restore saved job and retry"
        :aria-label="`Restore saved job and retry ${item.title}`"
        size="small"
        severity="warning"
        outlined
        :loading="downloadActionId === item.id"
        :disabled="Boolean(downloadActionId)"
        @click="recoverQueueItem(item)"
      />
      <Button
        v-if="item.failedChapterCount"
        icon="pi pi-exclamation-triangle"
        severity="warning"
        text
        size="small"
        :title="`${expandedFailedChapterId === item.id ? 'Hide' : 'Show'} failed or omitted chapters`"
        :aria-label="`${expandedFailedChapterId === item.id ? 'Hide' : 'Show'} ${item.failedChapterCount.toLocaleString()} failed or omitted chapters for ${item.title}`"
        :aria-expanded="expandedFailedChapterId === item.id"
        :aria-controls="`failed-chapters-${item.id}`"
        @click="toggleFailedChapterDetails(item)"
      />
      <Button
        v-if="item.status === 'paused'"
        icon="pi pi-play"
        title="Resume download"
        :aria-label="`Resume download for ${item.title}`"
        size="small"
        severity="secondary"
        outlined
        :loading="downloadActionId === item.id"
        :disabled="Boolean(downloadActionId)"
        @click="runDownloadAction(item, 'resume')"
      />
      <Button
        v-if="item.downloadOptions && ['failed', 'partially-completed', 'cancelled', 'packaging-failed'].includes(item.status)"
        icon="pi pi-refresh"
        :title="retryLabel(item)"
        :aria-label="`${retryLabel(item)} for ${item.title}`"
        size="small"
        severity="secondary"
        outlined
        :loading="downloadActionId === item.id"
        :disabled="Boolean(downloadActionId)"
        @click="runDownloadAction(item, 'retry')"
      />
      <QueuePackAction :item="item" />
      <Button
        v-if="item.downloadOptions && ['failed', 'partially-completed', 'paused', 'cancelled'].includes(item.status)"
        icon="pi pi-external-link"
        size="small"
        severity="secondary"
        text
        class="queue-item-browser-action"
        title="Open verification browser"
        :aria-label="`Open verification browser for ${item.title}`"
        :loading="browserOpeningId === item.id"
        :disabled="Boolean(browserOpeningId) || Boolean(browserRetryingId) || Boolean(downloadActionId)"
        @click="openItemInBrowser(item)"
      />
      <Button
        v-if="item.status === 'queued' || item.status === 'downloading'"
        icon="pi pi-pause"
        title="Pause download"
        :aria-label="`Pause download for ${item.title}`"
        size="small"
        severity="secondary"
        text
        :loading="downloadActionId === item.id"
        :disabled="Boolean(downloadActionId)"
        @click="runDownloadAction(item, 'pause')"
      />
      <template v-if="item.status === 'queued'">
        <Button
          icon="pi pi-angle-double-up"
          severity="secondary"
          text
          rounded
          size="small"
          aria-label="Move to top of queue"
          title="Move to top of queue"
          :disabled="queuedItems.findIndex((queued) => queued.id === item.id) === 0 || Boolean(downloadActionId)"
          @click="moveQueuedJob(item, 'top')"
        />
        <Button
          icon="pi pi-arrow-up"
          severity="secondary"
          text
          rounded
          size="small"
          aria-label="Move up in queue"
          title="Move up"
          :disabled="queuedItems.findIndex((queued) => queued.id === item.id) === 0 || Boolean(downloadActionId)"
          @click="moveQueuedJob(item, 'up')"
        />
        <Button
          icon="pi pi-arrow-down"
          severity="secondary"
          text
          rounded
          size="small"
          aria-label="Move down in queue"
          title="Move down"
          :disabled="queuedItems.findIndex((queued) => queued.id === item.id) === queuedItems.length - 1 || Boolean(downloadActionId)"
          @click="moveQueuedJob(item, 'down')"
        />
        <Button
          icon="pi pi-angle-double-down"
          severity="secondary"
          text
          rounded
          size="small"
          aria-label="Move to bottom of queue"
          title="Move to bottom of queue"
          :disabled="queuedItems.findIndex((queued) => queued.id === item.id) === queuedItems.length - 1 || Boolean(downloadActionId)"
          @click="moveQueuedJob(item, 'bottom')"
        />
      </template>
      <Button
        v-if="item.status === 'queued' || item.status === 'downloading' || item.status === 'paused'"
        icon="pi pi-times"
        title="Cancel download"
        :aria-label="`Cancel download for ${item.title}`"
        size="small"
        severity="danger"
        text
        :loading="downloadActionId === item.id"
        :disabled="Boolean(downloadActionId)"
        @click="runDownloadAction(item, 'cancel')"
      />
      <Button
        icon="pi pi-times"
        title="Remove from queue"
        :aria-label="`Remove ${item.title} from queue`"
        size="small"
        severity="danger"
        text
        :loading="removingId === item.id"
        :disabled="['discovering', 'queued', 'downloading', 'paused'].includes(item.status) || Boolean(removingId) || Boolean(refreshingId) || Boolean(retryingId) || Boolean(downloadActionId) || clearing || batchQueueing"
        @click="removeItem(item)"
      />
    </div>
  </div>
</template>
