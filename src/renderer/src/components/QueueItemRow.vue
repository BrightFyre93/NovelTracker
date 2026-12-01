<script setup lang="ts">
import Button from 'primevue/button'
import ProgressBar from 'primevue/progressbar'
import type { DiscoveryQueueItemSummary } from '../../../shared/contracts'
import { isSiteExtractionModeCompatible } from '../../../shared/siteExtractionPreferences'
import { useQueueViewContext } from './queueViewContext'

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
  selectedQueueItemIds,
  expandedFailedChapterId,
  loadingFailedChapterId,
  failedChapterDetails,
  queuedItems,
  isQueueItemSelectable,
  toggleQueueItemSelection,
  sourceHost,
  sourceUrlForItem,
  copySourceUrl,
  effectiveRequestDelay,
  chaptersRemaining,
  estimatedTimeRemaining,
  parserModeForItem,
  isParserModeDirty,
  updateParserModeDraft,
  hasQueueableChapters,
  toggleFailedChapterDetails,
  refreshItem,
  retryItem,
  forceRetryItem,
  openItemInBrowser,
  retryItemWithBrowser,
  cancelQueueDiscovery,
  runDownloadAction,
  recoverQueueItem,
  repackageOffline,
  saveAvailableChapters,
  queueOneRecommendedEpub,
  openQueueItem,
  moveQueuedJob,
  acceptRecommendations,
  removeItem
} = useQueueViewContext()
</script>

<template>
  <div class="queue-item">
    <div class="queue-item-summary">
      <div class="queue-item-heading">
        <label v-if="isQueueItemSelectable(item.id)" class="queue-item-select">
          <input
            type="checkbox"
            :checked="selectedQueueItemIds.includes(item.id)"
            :aria-label="`Select ${item.title} for batch queueing`"
            @change="toggleQueueItemSelection(item.id)"
          />
        </label>
        <strong>{{ item.title }}</strong>
        <span>
          {{ item.origin === 'tracker' ? 'Tracker' : 'Manual URL' }} · {{ sourceHost(sourceUrlForItem(item)) }}
          <template v-if="item.separateJob"> · Separate job</template>
        </span>
        <span class="queue-item-source-group">
          <span class="queue-item-source-url" :title="sourceUrlForItem(item)">
            {{ sourceUrlForItem(item) }}
          </span>
          <Button
            icon="pi pi-copy"
            severity="secondary"
            text
            rounded
            size="small"
            :aria-label="`Copy source URL for ${item.title}`"
            title="Copy full source URL"
            @click="copySourceUrl(item)"
          />
        </span>
      </div>
      <div class="queue-item-detail-grid">
        <div class="queue-item-detail-column">
          <span v-if="item.chapterSummary.total">
            {{ item.chapterSummary.selected.toLocaleString() }} selected ·
            {{ item.chapterSummary.recommended.toLocaleString() }} suggested of {{ item.chapterSummary.total.toLocaleString() }}
            <template v-if="item.chapterSummary.latestTitle"> · latest: {{ item.chapterSummary.latestTitle }}</template>
          </span>
          <span v-if="item.recommendationSummary" class="queue-item-recommendation" :title="item.recommendationSummary">
            {{ item.recommendationSummary }}
          </span>
          <span v-if="item.discoveredAt">Discovered {{ new Date(item.discoveredAt).toLocaleString() }}</span>
          <span v-if="item.parserName">Discovery parser: {{ item.parserName }} · Host request interval: {{ effectiveRequestDelay(item) }}</span>
          <div
            v-if="item.status === 'needs-review' || item.status === 'ready' || (
              ['failed', 'cancelled'].includes(item.status) && !item.downloadOptions
            )"
            class="queue-item-parser-controls"
          >
            <label :for="`parser-mode-${item.id}`">Discovery parser</label>
            <select
              :id="`parser-mode-${item.id}`"
              class="configuration-select"
              :value="parserModeForItem(item)"
              :aria-label="`Discovery parser for ${item.title}`"
              :disabled="Boolean(refreshingId) || Boolean(downloadActionId)"
              @change="updateParserModeDraft(item, $event)"
            >
              <option value="automatic">Automatic</option>
              <option value="generic-html">Generic HTML</option>
              <option v-if="isSiteExtractionModeCompatible(sourceUrlForItem(item), 'novelfull')" value="novelfull">
                NovelFull
              </option>
            </select>
            <Button
              icon="pi pi-check"
              severity="secondary"
              text
              rounded
              size="small"
              :aria-label="`Apply discovery parser for ${item.title}`"
              title="Apply parser and rediscover"
              :loading="refreshingId === item.id"
              :disabled="!isParserModeDirty(item) || Boolean(refreshingId) || Boolean(retryingId) || Boolean(removingId) || clearing || batchQueueing || Boolean(downloadActionId)"
              @click="refreshItem(item, parserModeForItem(item))"
            />
          </div>
        </div>
        <div class="queue-item-detail-column">
          <span
            v-if="item.downloadOptions && ['queued', 'downloading', 'paused'].includes(item.status) && chaptersRemaining(item) !== null"
            class="queue-remaining-chapters"
          >
            {{ chaptersRemaining(item)?.toLocaleString() }} chapters left ·
            {{ item.progress?.current.toLocaleString() }} of {{ item.progress?.total.toLocaleString() }} complete
          </span>
          <span
            v-if="item.downloadOptions && !item.repackageOnly && ['queued', 'downloading', 'paused'].includes(item.status) && estimatedTimeRemaining(item) !== null"
            class="queue-estimated-time"
            title="Rough estimate using this domain's request delay plus a 1-second per-chapter buffer. Server waits, retries, and image sizes can change it."
          >
            Estimated time left: {{ estimatedTimeRemaining(item) }}
          </span>
          <span v-if="item.repackageOnly && ['queued', 'downloading'].includes(item.status)" class="queue-item-rechecking">
            <i class="pi pi-box" aria-hidden="true"></i>
            {{ item.saveAvailableChaptersOnly
              ? 'Saving available chapters offline — missing chapters remain available for retry'
              : 'Offline repackaging from saved content — no network requests' }}
          </span>
          <div v-else-if="item.status === 'discovering' && !item.downloadOptions" class="queue-item-rechecking">
            <span><i class="pi pi-spin pi-spinner" aria-hidden="true"></i> {{ item.progress?.message ?? 'Discovering chapters…' }}</span>
            <ProgressBar
              v-if="item.progress && item.progress.total > 0"
              :value="Math.round((item.progress.current / item.progress.total) * 100)"
              :show-value="false"
              class="queue-item-progress"
              :aria-label="`${item.title} chapter discovery progress`"
            />
          </div>
          <span v-else-if="item.progress && item.status !== 'completed'">
            <template
              v-if="item.downloadOptions && (
                ['queued', 'downloading', 'paused'].includes(item.status) ||
                (item.status === 'partially-completed' && Boolean(item.outputPath))
              )"
            >
              {{ item.progress.message }}
            </template>
            <template v-else>
              {{ item.progress.current }} / {{ item.progress.total }} chapters · {{ item.progress.message }}
            </template>
          </span>
        </div>
      </div>
      <span v-if="item.discoveryChanges" class="queue-item-change">{{ item.discoveryChanges }}</span>
      <span v-if="item.outputPath" class="queue-item-output" :title="item.outputPath">
        <template v-if="(item.outputPaths?.length ?? 0) > 1">
          {{ item.outputPaths?.length }} EPUB volumes: {{ item.outputPaths?.map((output) => output.path).join(', ') }}
        </template>
        <template v-else>{{ item.outputPath }}</template>
      </span>
      <Button
        v-if="item.failedChapterCount"
        icon="pi pi-exclamation-triangle"
        severity="warning"
        text
        size="small"
        class="queue-item-failures-button"
        :title="`${expandedFailedChapterId === item.id ? 'Hide' : 'Show'} failed or omitted chapter details`"
        :aria-label="`${expandedFailedChapterId === item.id ? 'Hide' : 'Show'} ${item.failedChapterCount.toLocaleString()} failed or omitted chapter details for ${item.title}`"
        :aria-expanded="expandedFailedChapterId === item.id"
        :aria-controls="`failed-chapters-${item.id}`"
        @click="toggleFailedChapterDetails(item)"
      />
      <span v-if="item.error" class="queue-item-error">{{ item.error }}</span>
      <div
        v-if="expandedFailedChapterId === item.id"
        :id="`failed-chapters-${item.id}`"
        class="queue-item-failure-details"
      >
        <span v-if="loadingFailedChapterId === item.id">Loading failed chapter details…</span>
        <span v-else-if="failedChapterDetails.length === 0">No failed or omitted chapters remain.</span>
        <div v-for="(chapter, index) in failedChapterDetails" :key="`${chapter.url}-${index}`">
          <strong>{{ chapter.title || `Chapter ${index + 1}` }}</strong>
          <span class="queue-item-failure-url">{{ chapter.url }}</span>
          <span v-if="chapter.omitted" class="queue-item-failure-status">
            Omitted under job policy · HTTP {{ chapter.httpStatus ?? 'unknown' }}
          </span>
          <span v-else-if="chapter.httpStatus" class="queue-item-failure-status">
            HTTP {{ chapter.httpStatus }}
          </span>
          <span class="queue-item-failure-error">{{ chapter.error }}</span>
        </div>
      </div>
    </div>
    <span class="history-status" :class="`status-${item.status}`">
      <i v-if="item.status === 'discovering' && item.downloadOptions" class="pi pi-spin pi-spinner" aria-hidden="true"></i>
      {{ item.status === 'discovering' && item.downloadOptions ? 'rechecking chapters' : item.status.replace('-', ' ') }}
    </span>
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
          v-if="item.status === 'packaging-failed'"
          icon="pi pi-box"
          title="Retry packaging"
          :aria-label="`Retry packaging for ${item.title}`"
          size="small"
          severity="warning"
          outlined
          :loading="downloadActionId === item.id"
          :disabled="Boolean(downloadActionId)"
          @click="repackageOffline(item)"
        />
        <Button
          v-if="item.downloadOptions && ['failed', 'partially-completed', 'cancelled', 'packaging-failed'].includes(item.status)"
          icon="pi pi-refresh"
          title="Retry download"
          :aria-label="`Retry download for ${item.title}`"
          size="small"
          severity="secondary"
          outlined
          :loading="downloadActionId === item.id"
          :disabled="Boolean(downloadActionId)"
          @click="runDownloadAction(item, 'retry')"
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
          v-if="item.downloadOptions && ['failed', 'partially-completed', 'cancelled'].includes(item.status)"
          icon="pi pi-save"
          title="Save available chapters"
          :aria-label="`Save available chapters for ${item.title}`"
          size="small"
          severity="secondary"
          outlined
          :loading="downloadActionId === item.id"
          :disabled="Boolean(downloadActionId)"
          @click="saveAvailableChapters(item)"
        />
        <Button
          v-if="item.downloadOptions && item.failedChapterCount === 0 && ['failed', 'partially-completed', 'cancelled'].includes(item.status)"
          icon="pi pi-box"
          title="Repackage offline"
          :aria-label="`Repackage ${item.title} offline`"
          size="small"
          severity="secondary"
          outlined
          :loading="downloadActionId === item.id"
          :disabled="Boolean(downloadActionId)"
          @click="repackageOffline(item)"
        />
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
    <ProgressBar
      v-if="item.downloadOptions && item.progress && item.progress.total > 0 && ['queued', 'downloading', 'paused', 'partially-completed'].includes(item.status)"
      :value="Math.round((item.progress.current / item.progress.total) * 100)"
      :show-value="false"
      class="queue-item-progress"
      :aria-label="`${item.title} download progress`"
    />
  </div>
</template>
