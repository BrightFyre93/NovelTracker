<script setup lang="ts">
import Button from 'primevue/button'
import ProgressBar from 'primevue/progressbar'
import type { DiscoveryQueueItemSummary } from '../../../shared/contracts'
import { isSiteExtractionModeCompatible } from '../../../shared/siteExtractionPreferences'
import { useQueueViewContext } from './queueViewContext'
import QueueItemActions from './QueueItemActions.vue'
import QueueJobRecovery from './QueueJobRecovery.vue'
import QueueSourceUrlEditor from './QueueSourceUrlEditor.vue'

defineProps<{ item: DiscoveryQueueItemSummary }>()

const {
  downloadActionId,
  refreshingId,
  retryingId,
  removingId,
  clearing,
  batchQueueing,
  selectedQueueItemIds,
  expandedFailedChapterId,
  loadingFailedChapterId,
  failedChapterDetails,
  isQueueItemSelectable,
  toggleQueueItemSelection,
  sourceHost,
  sourceUrlForItem,
  copySourceUrl,
  effectiveRequestDelay,
  estimatedTimeRemaining,
  parserModeForItem,
  isParserModeDirty,
  updateParserModeDraft,
  toggleFailedChapterDetails,
  refreshItem
} = useQueueViewContext()
</script>

<template>
  <div class="queue-item" role="group" :aria-label="item.title">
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
          <QueueSourceUrlEditor
            v-if="!item.downloadOptions && ['needs-review', 'ready', 'failed', 'cancelled'].includes(item.status)"
            :item="item"
          />
        </span>
      </div>
      <div class="queue-item-detail-grid">
        <div class="queue-item-detail-column">
          <span v-if="item.chapterSummary.total && !item.downloadOptions">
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
      <QueueJobRecovery v-if="item.downloadOptions" :item="item" />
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
    <QueueItemActions :item="item" />
    <ProgressBar
      v-if="item.downloadOptions && item.progress && item.progress.total > 0 && ['queued', 'downloading', 'paused', 'partially-completed'].includes(item.status)"
      :value="Math.round((item.progress.current / item.progress.total) * 100)"
      :show-value="false"
      class="queue-item-progress"
      :aria-label="`${item.title} download progress`"
    />
  </div>
</template>
